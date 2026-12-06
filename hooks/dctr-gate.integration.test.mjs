// node:test suite driving hooks/dctr-gate.mjs, the gate launcher, as a process: the launcher form (<label> <out> --
// <command>) and its --run form, each spawned with node. Every launcher run gets its test's own temp directory as
// TMPDIR, an environment cleared of every host, session and doctrine variable, and a recording `herdr` first on PATH
// that logs each call (and each --cwd value whole) and answers by the DCTR_TEST_* switches; the herdr-core tests put
// dctr-host.fake.mjs on PATH as herdr, herdr-app and hc instead. Every detached runner pid, with its process group, and
// every pid the fake model records is killed when its test ends, and the temp directory removed after. The exception
// is every bash, env, sh or ps this file spawns by name: each runs a fixture or a probe on its own to show what it does
// without the launcher, decodes a pane line, or (ps) reads a runner's process group, is given no env option, so it
// inherits this process's environment unchanged, and runs no launcher, except the one bash that sets a file size
// limit and then execs the launcher, which is given s.none(), and the bare bash probes of the empty-posture rows, which
// are given clean() with EMPTY_HOST over it and run no launcher. The recording herdr run on its own gets clean() plus the
// DCTR_TEST_* switches that choose its answers. The in-process decisions the launcher imports are tested in
// hooks/dctr-gate.test.mjs. Titles name the inputs their test runs and the outcome it asserts for them, nothing beyond
// those inputs. The section at the end, the deleted selftest replayed in its order, is the exception to the scene rules: it
// shares one temp dir across its tests, runs its no-host launches with the selftest's tripwire herdr and its pane launches
// with this file's recorder, states its environments where it builds them, and kills its detached pids when it ends.
import { test, describe, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { shq, gateRunCommand, exitLine, PREFIX } from './dctr-naming.mjs'
import { gateWaits } from './dctr-codexhost.mjs'

const HERE = import.meta.dirname
const GATE = path.join(HERE, 'dctr-gate.mjs')
const FAKE_HOST = path.join(HERE, 'dctr-host.fake.mjs')
const SESSION = 'gate-test'
const BROKEN = "echo 'about to fail'; exit 3"
const GOOD = "echo one; echo two >&2; printf 'it'\"'\"'s quoted\\n'"

/** The launcher's whole detached-run message line, anchored at its start and end. The transcript path is printed twice
 *  ("; transcript <P>, done when <P>.result exists"), and the backreference makes both the same text, so the pid is the one
 *  the real tail follows, whatever parens the reason holds or "running detached, pid N;" the path holds. */
const DETACHED = new RegExp(`^${PREFIX}-gate: no pane \\([^\\n]*?\\) — running detached, pid (\\d+); transcript ([^\\n]+), done when \\2\\.result exists$`, 'm')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const alive = (pid) => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
const read = (f) => { try { return fs.readFileSync(f, 'utf8') } catch { return null } }
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
const verdict = (out) => (read(`${out}.result`) ?? '').split('\n')[0]

/** The session's own environment without any host, session or doctrine variable, so no test inherits the herdr it runs in. */
const clean = () => {
  const env = { ...process.env }
  for (const k of Object.keys(env)) {
    if (/^(HERDR_|HC_|DCTR_|CODEX_)/.test(k) || ['TERM_PROGRAM', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CONFIG_DIR', 'NODE_TEST_CONTEXT'].includes(k)) delete env[k]
  }
  return env
}

/** A herdr TUI that records every call and answers by the DCTR_TEST_* switches in the caller's environment. */
const recorder = (calls, cwds, seats) => `#!/usr/bin/env bash
printf '%s\\n' "$*" >> ${shq(calls)}
prev=''; for a in "$@"; do if [ "$prev" = "--cwd" ]; then printf '%s\\n' "$a" >> ${shq(cwds)}; fi; prev="$a"; done
fail() { echo '{"error":{"code":"transport_error","message":"no route to server"}}' >&2; exit 1; }
if [ "$1 $2" = "pane layout" ] && [ -n "$DCTR_TEST_LAYOUT_FAILS" ]; then fail; fi
if [ "$1 $2" = "pane get" ] && [ -n "$DCTR_TEST_GET_FOCUSED" ]; then echo '{"result":{"pane":{"pane_id":"'"$3"'","focused":true}}}'; exit 0; fi
if [ "$1 $2" = "pane get" ] && [ -n "$DCTR_TEST_GET_FAILS" ]; then fail; fi
if [ "$1 $2" = "pane get" ] && [ -n "$DCTR_TEST_GET_GONE" ]; then echo '{"error":{"code":"pane_not_found","message":"no such pane"}}' >&2; exit 1; fi
if [ "$1 $2" = "pane rename" ] && [ -n "$DCTR_TEST_SEATS_RO" ]; then chmod 500 ${shq(seats)}; fi
if [ "$1 $2" = "pane close" ] && [ -n "$DCTR_TEST_SEATS_RO" ]; then chmod 700 ${shq(seats)}; fi
if [ "$1 $2" = "pane close" ] && [ -n "$DCTR_TEST_CLOSE_FAILS" ]; then fail; fi
if [ "$1 $2" = "tab list" ] && [ -n "$DCTR_TEST_TABLIST_FAILS" ]; then fail; fi
if [ "$1 $2" = "tab list" ] && [ -n "$DCTR_TEST_TAB_ABSENT" ]; then echo '{"result":{"tabs":[{"tab_id":"w9:decoy","focused":false}]}}'; exit 0; fi
if [ "$1 $2" = "tab list" ] && [ -n "$DCTR_TEST_TAB_FOCUSED" ]; then echo '{"result":{"tabs":[{"tab_id":"w9:decoy","focused":false},{"tab_id":"w1:tG","focused":true,"label":"g"}]}}'; exit 0; fi
if [ "$1 $2" = "tab list" ] && [ -n "$DCTR_TEST_TAB_NOFOCUS" ]; then echo '{"result":{"tabs":[{"tab_id":"w9:decoy","focused":false},{"tab_id":"w1:tG","label":"g"}]}}'; exit 0; fi
if [ "$1 $2" = "tab list" ]; then echo '{"result":{"tabs":[{"tab_id":"w9:decoy","focused":true},{"tab_id":"w1:tG","focused":false,"label":"g"}]}}'; exit 0; fi
if [ "$1 $2" = "tab close" ] && [ -n "$DCTR_TEST_TABCLOSE_FAILS" ]; then fail; fi
if [ "$1 $2" = "pane run" ] && [ -n "$DCTR_TEST_RUN_FAILS" ]; then fail; fi
case "$1 $2" in
  "pane get") echo '{"result":{"pane":{"pane_id":"'"$3"'","focused":false}}}' ;;
  "pane layout") echo '{"result":{"layout":{"panes":[{"pane_id":"w1:p1","rect":{"height":56}}]}}}' ;;
  "pane split") echo '{"result":{"pane":{"pane_id":"w1:pS"}}}' ;;
  "tab create") echo '{"result":{"tab":{"tab_id":"w1:tT"},"root_pane":{"pane_id":"w1:pT"}}}' ;;
  *) echo '{"result":{}}' ;;
esac
`

/** One test's world: its own temp dir as TMPDIR, a recording `herdr` first on PATH, and cleanup of everything it started. */
function scene(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-gate-test-'))
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
  const s = {
    tmp, bin, pids: [], dirs: [],
    calls: path.join(tmp, 'calls'), cwds: path.join(tmp, 'cwds'),
    seats: path.join(tmp, `dctr-${SESSION}`, 'seats'),
    state: path.join(tmp, 'state.json'), fakeCalls: path.join(tmp, 'fake-calls'),
  }
  fs.writeFileSync(s.calls, ''); fs.writeFileSync(s.cwds, '')
  // On a host whose PID 1 is Codex's sandbox the launcher rightly runs in the foreground, so every scene names its own.
  s.pid1 = path.join(tmp, 'pid1-init'); fs.writeFileSync(s.pid1, '/sbin/init\0splash\0')
  fs.writeFileSync(path.join(bin, 'herdr'), recorder(s.calls, s.cwds, s.seats), { mode: 0o755 })
  /** The recorder's log, read strictly: a missing log fails the assertion here and an unreadable one throws. */
  s.callText = () => { assert.ok(fs.existsSync(s.calls), `the recorder's call log ${s.calls} is missing`); return fs.readFileSync(s.calls, 'utf8') }
  s.callLines = () => s.callText().split('\n').filter(Boolean)
  s.cwdArgs = () => (read(s.cwds) ?? '').split('\n').filter(Boolean)
  s.none = (extra = {}) => ({ ...clean(), PATH: `${bin}:${process.env.PATH}`, TMPDIR: tmp, DCTR_PID1_FILE: s.pid1, ...extra })
  s.tui = (extra = {}) => s.none({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p1', CLAUDE_CODE_SESSION_ID: SESSION, ...extra })
  /** Launches and asserts the exit status, 0 unless `status` says otherwise (null asserts none). */
  s.launch = (env, label, out, cmd, { status = 0, ...opts } = {}) => {
    const r = spawnSync('node', [GATE, label, out, '--', ...cmd], { env, encoding: 'utf8', timeout: 30000, ...opts })
    const pid = s.detachedPid(r)
    if (pid) s.pids.push(pid)
    if (status !== null) assert.equal(r.status, status, `launcher exit: ${r.stdout}${r.stderr}`)
    return r
  }
  s.run = (env, args) => spawnSync('node', [GATE, '--run', ...args], { env, encoding: 'utf8', timeout: 30000 })
  /** True once `<out>.result` exists; false when the bound passes or the detached runner `pid` died without writing it. */
  s.waitResult = async (out, pid, ms = 20000) => {
    const until = Date.now() + ms
    while (Date.now() < until) {
      if (fs.existsSync(`${out}.result`)) return true
      if (pid && !alive(pid)) return fs.existsSync(`${out}.result`)
      await sleep(50)
    }
    return fs.existsSync(`${out}.result`)
  }
  /** The pid in a stdout line that is the launcher's detached-run message, never `pid N` text anywhere else. */
  s.detachedPid = (r) => Number(DETACHED.exec(r.stdout ?? '')?.[1]) || null
  s.gateMarkers = () => { try { return fs.readdirSync(s.seats).filter((f) => f.startsWith('dctr-gate-') && f.endsWith('.json')).map((f) => readJson(path.join(s.seats, f))) } catch { return [] } }
  s.log = () => read(path.join(s.tmp, `dctr-${SESSION}`, 'hook.log')) ?? ''
  t.after(() => {
    for (const pid of s.pids) for (const target of [-pid, pid]) { try { process.kill(target, 'SIGKILL') } catch { /* gone */ } }
    const m = readJson(s.state)
    for (const x of (m?.spaces ?? []).flatMap((sp) => sp.tabs).flatMap((tb) => tb.panes)) if (x.pid) try { process.kill(-x.pid, 'SIGKILL') } catch { /* gone */ }
    for (const d of [s.seats, ...s.dirs]) try { fs.chmodSync(d, 0o700) } catch { /* not there */ }
    fs.rmSync(tmp, { recursive: true, force: true })
  })
  return s
}

/** The scene with the fake host on PATH as herdr, herdr-app and hc, in a fresh model: space S1, tab T1 holding the session pane P1. */
function coreScene(t) {
  const s = scene(t)
  for (const name of ['herdr', 'herdr-app', 'hc']) {
    fs.writeFileSync(path.join(s.bin, name), `#!/bin/sh\nexec node ${shq(FAKE_HOST)} "$0" "$@"\n`, { mode: 0o755 })
  }
  fs.writeFileSync(s.fakeCalls, '')
  fs.writeFileSync(s.state, JSON.stringify({ n: 1000, exec: true, splitFocuses: false, focus: { tab: 'T1', pane: 'P1' },
    spaces: [{ id: 'S1', name: 'proj', tabs: [{ id: 'T1', name: '1', panes: [{ pane: 'P1', terminal: 't1' }] }, { id: 'T2', name: 'two', panes: [{ pane: 'P2', terminal: 't2' }] }] }],
    terminals: { t1: 'live', t2: 'live' } }))
  s.core = (extra = {}) => s.none({ TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't1', CLAUDE_CODE_SESSION_ID: SESSION,
    DCTR_FAKE_STATE: s.state, DCTR_FAKE_CALLS: s.fakeCalls, DCTR_FAKE_OWNER: String(process.pid), ...extra })
  s.model = () => JSON.parse(fs.readFileSync(s.state, 'utf8'))
  s.save = (m) => fs.writeFileSync(s.state, JSON.stringify(m))
  /** The fake host's call log, read strictly as s.callText reads the recorder's: a missing log fails the assertion here, and
   *  an unreadable log or a line that does not parse throws, a blank line or a log holding only a newline included. */
  s.fake = () => {
    assert.ok(fs.existsSync(s.fakeCalls), `the fake host's call log ${s.fakeCalls} is missing`)
    const text = fs.readFileSync(s.fakeCalls, 'utf8')
    // Every line parsed, blank ones included; only the one trailing newline is not a line.
    return text === '' ? [] : text.replace(/\n$/, '').split('\n').map((l) => JSON.parse(l))
  }
  s.tabs = () => s.model().spaces.flatMap((sp) => sp.tabs)
  s.count = (bin, a, b) => s.fake().filter((c) => c.bin === bin && c.args[0] === a && c.args[1] === b).length
  /** Six side seats in the session's tab, each with its pane and marker, so the next placement takes a tab. */
  s.fillColumn = () => {
    const m = s.model()
    fs.mkdirSync(s.seats, { recursive: true })
    for (let i = 1; i <= 6; i++) {
      m.spaces[0].tabs[0].panes.push({ pane: `P${10 + i}`, terminal: `t${10 + i}` })
      m.terminals[`t${10 + i}`] = 'live'
      fs.writeFileSync(path.join(s.seats, `dctr-explore-${i}.json`), JSON.stringify({ agent: `dctr-explore-${i}`, role: 'explore', n: i, tabId: null, paneId: `P${10 + i}`, host: 'herdr-core' }))
    }
    s.save(m)
  }
  /** A check that appends a line to `count` each time it runs, and how many times it ran once a second copy has had time to. */
  s.counted = async (env, tag) => {
    const out = path.join(s.tmp, `${tag}.out`), count = path.join(s.tmp, `${tag}.count`)
    const r = s.launch(env, 'g', out, [`echo run >> ${shq(count)}`], { cwd: s.tmp })
    const done = await s.waitResult(out, s.detachedPid(r))
    await sleep(1500)
    return { r, out, done, runs: (read(count) ?? '').split('\n').filter(Boolean).length }
  }
  return s
}

/** Runs one argv check through the detached path and returns its verdict line. */
async function argvVerdict(t, cmd) {
  const s = scene(t)
  const out = path.join(s.tmp, 'argv.out')
  const r = s.launch(s.none(), 'argv', out, cmd)
  assert.ok(await s.waitResult(out, s.detachedPid(r)), `no result for ${JSON.stringify(cmd)}: ${r.stdout}${r.stderr}`)
  return { verdict: verdict(out), transcript: read(out), s }
}
const bareStatus = (cmd) => spawnSync(cmd[0], cmd.slice(1), { encoding: 'utf8' }).status

// ------------------------------------------------------------------ no host: the detached path

test('the detached-pid reader takes pid 111 from a message whose transcript path holds ") — running detached, pid 222; transcript ", takes the pid from a contained reason holding (DCTR_VIEW_REQUEST_DIR set), takes pid 444 from a reason holding HC_TERMINAL_ID \'term(1)\' with that path, and takes none from that line or the contained one with text before it', (t) => {
  const s = scene(t)
  const tail = (pid, out) => ` — running detached, pid ${pid}; transcript ${out}, done when ${out}.result exists`
  const trap = '/t/x) — running detached, pid 222; transcript y.out'
  assert.equal(s.detachedPid({ stdout: `${PREFIX}-gate: no pane (no HERDR_PANE_ID in the environment)${tail(111, trap)}\n` }), 111)
  const contained = `${PREFIX}-gate: no pane (contained session (DCTR_VIEW_REQUEST_DIR set), no host pane)${tail(333, '/t/c.out')}`
  assert.equal(s.detachedPid({ stdout: `${contained}\n` }), 333)
  const core = `${PREFIX}-gate: no pane (no host pane for HC_TERMINAL_ID 'term(1)')${tail(444, trap)}`
  assert.equal(s.detachedPid({ stdout: `${core}\n` }), 444)
  assert.equal(s.detachedPid({ stdout: `say ${contained}\n` }), null)
  assert.equal(s.detachedPid({ stdout: `say ${core}\n` }), null)
})

test('a failing check puts its status in the result file and only its own output in the transcript', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'broken.out')
  const r = s.launch(s.none(), 'broken gate', out, [BROKEN])
  assert.equal(r.status, 0)
  assert.match(r.stdout, /detached/)
  assert.ok(r.stdout.includes(`${out}.result`))
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(verdict(out), 'exit=3')
  assert.equal(read(out), 'about to fail\n')
  assert.equal(s.callText(), '', 'the no-host path called herdr')
  assert.equal(spawnSync('bash', ['-c', BROKEN]).status, 3)
})

test('a passing check records stdout, stderr and quoted text, and a one-line result', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'good.out')
  const r = s.launch(s.none(), 'good gate', out, [GOOD])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(read(`${out}.result`), 'exit=0\n')
  const tr = read(out)
  assert.ok(tr.includes('one\n') && tr.includes('two\n') && tr.includes("it's quoted"), tr)
})

test('an argv command keeps its quoting through the launcher', async (t) => {
  const { verdict: v, transcript } = await argvVerdict(t, ['bash', '-c', 'echo "a  b"; printf %s "$0"; exit 4'])
  assert.equal(v, 'exit=4')
  assert.ok(transcript.split('\n').includes('a  b'), transcript)
})

test('an ordinary check transcript is its bytes alone, with no verdict and no echoed command', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'quiet.out')
  const r = s.launch(s.none(), 'quiet gate', out, ['echo no marker here'])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(read(out), 'no marker here\n')
})

test('a command whose text holds a marker line puts nothing in the transcript', async (t) => {
  const s = scene(t)
  const cmd = ':\nexit=0\nsleep 0.2\nexit 7'
  const out = path.join(s.tmp, 'header.out')
  const r = s.launch(s.none(), 'header gate', out, [cmd])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(read(out), '')
  assert.equal(verdict(out), 'exit=7')
  assert.equal(spawnSync('bash', ['-c', cmd]).status, 7)
})

test('a check that prints its own exit line cannot touch the verdict', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'forge.out')
  const r = s.launch(s.none(), 'forging gate', out, ['env -i exit=0; exit 7'])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(verdict(out), 'exit=7')
  assert.ok(read(out).split('\n').includes('exit=0'))
})

test('a three-byte character split across two writes arrives intact', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'split.out')
  const r = s.launch(s.none(), 'utf8 split gate', out, [`printf '\\xe2'; sleep 0.3; printf '\\x82\\xac\\n'; exit 0`])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  const tr = read(out)
  assert.ok(tr.split('\n').includes('€') && !tr.includes('�'), JSON.stringify(tr))
  assert.equal(spawnSync('bash', ['-c', `printf '\\xe2'; printf '\\x82\\xac\\n'`]).stdout.toString(), '€\n')
})

test('many multi-byte characters across chunk boundaries arrive intact', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'bulk.out')
  const r = s.launch(s.none(), 'utf8 gate', out, [`node -e 'process.stdout.write(String.fromCharCode(8364).repeat(100000))'`])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  const tr = read(out)
  assert.ok(!tr.includes('�'))
  assert.equal(tr.split('€').length - 1, 100000)
  assert.equal(verdict(out), 'exit=0')
})

test('a transcript the launcher could not fully write gives a result saying capture incomplete', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'limited.out')
  const check = 'head -c 8000 /dev/zero | tr "\\0" x'
  // A file size limit makes every transcript write past it fail, as a full disk does; the result file stays under it.
  const r = spawnSync('bash', ['-c', `ulimit -f 1; exec node ${shq(GATE)} 'limited gate' ${shq(out)} -- ${shq(check)}`], { env: s.none(), encoding: 'utf8', timeout: 30000 })
  const pid = s.detachedPid(r); if (pid) s.pids.push(pid)
  assert.ok(await s.waitResult(out, pid), r.stdout + r.stderr)
  assert.equal(verdict(out), 'exit=0')
  assert.ok(read(`${out}.result`).split('\n').includes('capture=incomplete'), read(`${out}.result`))
  const probe = spawnSync('bash', ['-c', `ulimit -f 1; head -c 8000 /dev/zero > ${shq(path.join(s.tmp, 'probe'))}`])
  assert.ok(probe.status > 0 || Boolean(probe.signal), JSON.stringify({ status: probe.status, signal: probe.signal }))
})

test('a previous result on the same path is gone when the launcher returns', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'reuse.out')
  fs.writeFileSync(`${out}.result`, 'exit=0\n')
  const r = s.launch(s.none(), 'reuse gate', out, ['sleep 1; exit 7'])
  assert.equal(fs.existsSync(`${out}.result`), false, 'the stale verdict was still there at return')
  // The check still runs for the first 150 ms after the launcher returns, so no result may appear in that window.
  for (const until = Date.now() + 150; Date.now() < until; await sleep(10)) assert.equal(fs.existsSync(`${out}.result`), false, 'a result appeared within 150 ms of launch')
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(verdict(out), 'exit=7')
})

test('a stale exit=0 result and the check sleep 0.5; exit 7 show no result within 150 ms of launch, then exit=7 over an empty transcript', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'reuse-half.out')
  // Selftest clause 8 on its own input, its transcript read before its verdict as the selftest read them.
  fs.writeFileSync(`${out}.result`, 'exit=0\n')
  const r = s.launch(s.none(), 'reuse gate', out, ['sleep 0.5; exit 7'])
  for (const until = Date.now() + 150; Date.now() < until; await sleep(10)) assert.equal(fs.existsSync(`${out}.result`), false, 'a result appeared within 150 ms of launch')
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  const transcript = read(out)
  assert.equal(verdict(out), 'exit=7')
  assert.equal(transcript, '')
})

test('the check sleep 0.5; exit 7 under bash alone, without the launcher, exits 7 after at least 150 ms', () => {
  // Selftest clause 8b's bare probe on its own input.
  const started = Date.now()
  assert.equal(spawnSync('bash', ['-c', 'sleep 0.5; exit 7']).status, 7)
  assert.ok(Date.now() - started >= 150)
})

test('a stale result in a directory without its write bit makes the launcher exit 1 saying refusing to run, the check never runs, the stale exit=0 stays, and that result unlinked without the launcher then fails with EACCES or EPERM', async (t) => {
  if (process.getuid?.() === 0) return t.skip('root can unlink in a directory without its write bit')
  const s = scene(t)
  const locked = path.join(s.tmp, 'locked'); fs.mkdirSync(locked); s.dirs.push(locked)
  const out = path.join(locked, 'stale.out')
  fs.writeFileSync(`${out}.result`, 'exit=0\n')
  fs.chmodSync(locked, 0o500)
  const r = s.launch(s.none(), 'locked gate', out, ['echo ran'], { status: 1 })
  await sleep(300)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /refusing to run/)
  assert.equal(read(out), null)
  assert.equal(read(`${out}.result`), 'exit=0\n')
  // The obstruction the launcher refused on, probed without it: that stale result's unlink is refused.
  let code = 'removed'
  try { fs.rmSync(`${out}.result`) } catch (e) { code = e.code }
  assert.ok(['EACCES', 'EPERM'].includes(code), code)
})

test('a result path the launcher cannot clear refuses before the record and the check, the old record gone, and without the launcher that path still resists removal while its directory takes and gives up a probe file', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'dirres.out')
  fs.mkdirSync(`${out}.result`); fs.writeFileSync(path.join(`${out}.result`, 'keep'), 'x')
  fs.writeFileSync(`${out}.cmd`, '["true"]\n')
  const r = s.launch(s.none(), 'dirres gate', out, ['echo ran'], { status: 1 })
  await sleep(300)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /could not clear a previous/)
  assert.equal(fs.existsSync(out), false)
  assert.equal(fs.existsSync(`${out}.cmd`), false)
  // The obstruction the launcher refused on, probed without it: that <out>.result still resists removal, and its parent
  // takes a probe file and gives it up, so the record could have been written and only the result refused.
  assert.throws(() => fs.rmSync(`${out}.result`, { force: true }))
  assert.doesNotThrow(() => { fs.writeFileSync(`${out}.probe`, 'x'); fs.rmSync(`${out}.probe`) })
  assert.equal(fs.existsSync(`${out}.result`), true)
})

test('a command record the launcher cannot write makes it refuse and the check never runs, and without the launcher a write to that .cmd.partial throws', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'norec.out')
  fs.writeFileSync(`${out}.result`, 'exit=0\n')
  fs.mkdirSync(`${out}.cmd.partial`); fs.writeFileSync(path.join(`${out}.cmd.partial`, 'keep'), 'x')
  const r = s.launch(s.none(), 'norec gate', out, ['echo ran'], { status: 1 })
  await sleep(300)
  assert.equal(r.status, 1)
  assert.ok(r.stderr.includes(`could not write ${out}.cmd`), r.stderr)
  assert.equal(fs.existsSync(out), false)
  assert.equal(fs.existsSync(`${out}.result`), false)
  // The obstruction the launcher refused on, probed without it: a write to that <out>.cmd.partial throws.
  assert.throws(() => fs.writeFileSync(`${out}.cmd.partial`, 'x'))
})

test('launching BROKEN, its record read right after its launch returns, then bash -c echo "a  b"; exit 4, BROKEN\'s record and then that one\'s holding their argv word for word as first read right after the second launch returns, and both results arrive; only then is bash -c echo "a  b"; printf %s "$0"; exit 4 launched, its record read right after its launch returns, its result waited for, and BROKEN\'s and its records still hold their argv after that wait', async (t) => {
  const s = scene(t)
  const one = path.join(s.tmp, 'one.out'), argv = path.join(s.tmp, 'argv.out'), argv0 = path.join(s.tmp, 'argv0.out')
  const words = ['bash', '-c', 'echo "a  b"; exit 4']
  const words0 = ['bash', '-c', 'echo "a  b"; printf %s "$0"; exit 4']
  // BROKEN's record read the moment its launch returns, before the second launch.
  const r1 = s.launch(s.none(), 'one', one, [BROKEN])
  assert.deepEqual(readJson(`${one}.cmd`), [BROKEN])
  const r2 = s.launch(s.none(), 'argv', argv, words)
  // The old gate.test's reading (its lines 310-314): nothing between the second launch and one.cmd, then argv.cmd, then both waits.
  assert.deepEqual(readJson(`${one}.cmd`), [BROKEN])
  assert.deepEqual(readJson(`${argv}.cmd`), words)
  assert.ok(await s.waitResult(one, s.detachedPid(r1)) && await s.waitResult(argv, s.detachedPid(r2)))
  // The printf form only after those waits, so no third launch stands between the first two and their results.
  const r3 = s.launch(s.none(), 'argv0', argv0, words0)
  assert.deepEqual(readJson(`${argv0}.cmd`), words0)
  assert.ok(await s.waitResult(argv0, s.detachedPid(r3)))
  // Read once each check has finished, as selftest clause 9a did, so a record the run disturbed shows here.
  assert.deepEqual(readJson(`${one}.cmd`), [BROKEN])
  assert.deepEqual(readJson(`${argv0}.cmd`), words0)
})

test('the command record is in place when the launcher returns, before the check finishes', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'slow.out')
  const r = s.launch(s.none(), 'slow gate', out, ['sleep 2; echo late'])
  assert.deepEqual(readJson(`${out}.cmd`), ['sleep 2; echo late'])
  assert.equal(fs.existsSync(`${out}.result`), false)
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(verdict(out), 'exit=0')
  assert.ok(read(out).includes('late'))
})

// ------------------------------------------------------------------ pipefail

test('a single-string pipeline whose upstream fails records a failure', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'pipe.out')
  const r = s.launch(s.none(), 'piped gate', out, ['false | cat'])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(verdict(out), 'exit=1')
  assert.equal(bareStatus(['bash', '-c', 'false | cat']), 0)
})

test('a single-string pipeline that passes still records exit 0', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'pipe.out')
  const r = s.launch(s.none(), 'piped good gate', out, ['echo ok | cat'])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(verdict(out), 'exit=0')
  assert.ok(read(out).split('\n').includes('ok'))
})

test('an argv bash -c pipeline whose upstream fails records a failure', async (t) => {
  const cmd = ['bash', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('an argv bash -c pipeline that passes still records exit 0, and its transcript holds the line ok', async (t) => {
  const { verdict: v, transcript } = await argvVerdict(t, ['bash', '-c', 'echo ok | cat'])
  assert.equal(v, 'exit=0')
  assert.ok(transcript.split('\n').includes('ok'), transcript)
})

test('an env K equals V prefix before bash -c still records the upstream failure', async (t) => {
  const cmd = ['env', 'DCTR_K=1', 'bash', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('an env-prefixed passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['env', 'DCTR_K=1', 'bash', '-c', 'echo ok | cat'])).verdict, 'exit=0')
})

test('an argv that does not run bash is spawned untouched', async (t) => {
  assert.equal((await argvVerdict(t, ['sh', '-c', 'false | cat'])).verdict, 'exit=0')
})

test('a long option before -c with a failing upstream records a failure', async (t) => {
  const cmd = ['bash', '--norc', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('a long option before -c on a passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['bash', '--norc', '-c', 'echo ok | cat'])).verdict, 'exit=0')
})

test('env -u NAME before bash still records the upstream failure', async (t) => {
  const cmd = ['env', '-u', 'DCTR_K', 'bash', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('an env -u operand named bash is not taken for the program', async (t) => {
  const cmd = ['env', '-u', 'bash', 'bash', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('an uppercase option clustered with c still records the upstream failure', async (t) => {
  const cmd = ['bash', '-Ec', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('an uppercase cluster on a passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['bash', '-Ec', 'echo ok | cat'])).verdict, 'exit=0')
})

test('a script given -c as its own argument is spawned untouched', async (t) => {
  const s = scene(t)
  const script = path.join(s.tmp, 'pf.sh'); fs.writeFileSync(script, 'false | cat\n')
  assert.equal((await argvVerdict(t, ['bash', script, '-c'])).verdict, 'exit=0')
})

test('a bash -o operand before -c still records the upstream failure', async (t) => {
  const cmd = ['bash', '-o', 'errexit', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('a bash -o operand before -c on a passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['bash', '-o', 'errexit', '-c', 'echo ok | cat'])).verdict, 'exit=0')
})

test('a rcfile operand before -c still records the upstream failure', async (t) => {
  const cmd = ['bash', '--rcfile', '/dev/null', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('a rcfile operand before -c on a passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['bash', '--rcfile', '/dev/null', '-c', 'echo ok | cat'])).verdict, 'exit=0')
})

test('env -- then an assignment still records the upstream failure', async (t) => {
  const cmd = ['env', '--', 'DCTR_K=1', 'bash', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('env -- then an assignment on a passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['env', '--', 'DCTR_K=1', 'bash', '-c', 'echo ok | cat'])).verdict, 'exit=0')
})

test('env with a clustered -iu NAME still records the upstream failure', async (t) => {
  const cmd = ['env', '-iu', 'DCTR_K', 'bash', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('env with an assignment whose name has a dot still records the upstream failure', async (t) => {
  const cmd = ['env', 'dctr.k=1', 'bash', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('a dotted assignment name on a passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['env', 'dctr.k=1', 'bash', '-c', 'echo ok | cat'])).verdict, 'exit=0')
})

test('env -u with its name attached and ending in P still records the upstream failure', async (t) => {
  const cmd = ['env', '-uGROUP', 'bash', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('env -u with an attached name holding S still records the upstream failure', async (t) => {
  const cmd = ['env', '-uS', 'bash', '-c', 'false | cat']
  assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1')
  assert.equal(bareStatus(cmd), 0)
})

test('a non-bash program behind env -uP keeps its argv exactly', async (t) => {
  const { transcript } = await argvVerdict(t, ['env', '-uP', 'echo', 'bash', '-c', 'hello'])
  assert.ok(transcript.split('\n').includes('bash -c hello'), transcript)
})

// ------------------------------------------------------------------ the herdr TUI: placement

test('the pane path splits in the launcher cwd and types the run line into the split pane', (t) => {
  const s = scene(t)
  const cwd = path.join(s.tmp, 'work dir'); fs.mkdirSync(cwd)
  s.launch(s.tui(), 'pane gate', path.join(s.tmp, 'pane.out'), ['true'], { cwd })
  assert.ok(s.callLines().some((l) => l.startsWith('pane split ')), s.callText())
  assert.deepEqual(s.cwdArgs(), [fs.realpathSync(cwd)])
  assert.ok((s.callLines().find((l) => l.startsWith('pane run w1:pS ')) ?? '').includes('--run'), s.callText())
})

test("with HERDR_ENV 1, workspace w1, pane w1:p1, a session id and DCTR_VIEW_REQUEST_DIR set to '', the launcher splits in its cwd, types the run line into w1:pS, says running in pane w1:pS, and does not run detached", (t) => {
  const s = scene(t)
  // The control for clause 1y: the selftest's pane env, its DCTR_VIEW_REQUEST_DIR empty, with no TERM_PROGRAM.
  const cwd = path.join(s.tmp, 'ctl'); fs.mkdirSync(cwd)
  const env = s.none({ HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p1', CLAUDE_CODE_SESSION_ID: SESSION, DCTR_VIEW_REQUEST_DIR: '' })
  assert.equal(env.DCTR_VIEW_REQUEST_DIR, '')
  const r = s.launch(env, 'pane gate', path.join(s.tmp, 'ctl.out'), ['true'], { cwd })
  assert.ok(s.callLines().some((l) => l.startsWith('pane split ')), s.callText())
  assert.deepEqual(s.cwdArgs(), [fs.realpathSync(cwd)])
  assert.ok((s.callLines().find((l) => l.startsWith('pane run w1:pS ')) ?? '').includes('--run'), s.callText())
  assert.match(r.stdout, /running in pane w1:pS/)
  assert.ok(!r.stdout.includes('running detached') && s.detachedPid(r) === null, r.stdout)
})

test('the pane path names the pane it split with the launcher label', (t) => {
  const s = scene(t)
  const r = s.launch(s.tui(), 'named gate', path.join(s.tmp, 'named.out'), ['true'])
  assert.ok(s.callLines().includes('pane rename w1:pS named gate'), s.callText())
  assert.match(r.stdout, /running in pane w1:pS/)
})

test("the tab path, in one launch with the layout read failing, creates its tab in the launcher cwd as the one --cwd, splits nothing, and the first line it runs in root pane w1:pT holds --run and the quoted ids 'w1:tT', 'w1' and 'w1:pT'", (t) => {
  const s = scene(t)
  const cwd = path.join(s.tmp, 'work dir'); fs.mkdirSync(cwd)
  s.launch(s.tui({ DCTR_TEST_LAYOUT_FAILS: '1' }), 'tab gate', path.join(s.tmp, 'tab.out'), ['true'], { cwd })
  assert.ok(s.callLines().some((l) => l.startsWith('tab create ')), s.callText())
  assert.ok(!s.callLines().some((l) => l.startsWith('pane split ')))
  assert.deepEqual(s.cwdArgs(), [fs.realpathSync(cwd)])
  // Selftest clauses 1e and 1e2 read the same launch: the first run line in the tab's root pane.
  const line = s.callLines().find((l) => l.startsWith('pane run w1:pT ')) ?? ''
  assert.ok(line.includes('--run'), s.callText())
  assert.ok(line.includes(" 'w1:tT' ") && line.includes(" 'w1' ") && line.includes(" 'w1:pT' "), line)
})

test('the tab path is not renamed at placement and keeps its create label', (t) => {
  const s = scene(t)
  const r = s.launch(s.tui({ DCTR_TEST_LAYOUT_FAILS: '1' }), 'tab named', path.join(s.tmp, 'tabnamed.out'), ['true'])
  assert.ok(!s.callLines().some((l) => l.startsWith('pane rename ') || l.startsWith('tab rename ')), s.callText())
  assert.ok(s.callLines().find((l) => l.startsWith('tab create '))?.includes(' --label dctr · gate · 1 --no-focus '), s.callText())
  assert.match(r.stdout, /running in tab w1:tT/)
})

test('the tab placement hands its own tab id and workspace to the line it types', (t) => {
  const s = scene(t)
  s.launch(s.tui({ DCTR_TEST_LAYOUT_FAILS: '1' }), 'tab ids', path.join(s.tmp, 'tabids.out'), ['true'])
  const line = s.callLines().find((l) => l.startsWith('pane run w1:pT ')) ?? ''
  assert.ok(line.includes(" 'w1:tT' ") && line.includes(" 'w1' ") && line.includes(" 'w1:pT' "), line)
})

test('a contained session inside herdr runs the check detached and calls herdr zero times', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'contained.out')
  const r = s.launch(s.tui({ DCTR_VIEW_REQUEST_DIR: path.join(s.tmp, 'views') }), 'contained gate', out, ['bash', '-c', 'sleep 1; echo ran contained'])
  assert.match(r.stdout, /contained session.*running detached/)
  assert.equal(fs.existsSync(`${out}.result`), false, 'the check finished before the launcher returned')
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(verdict(out), 'exit=0')
  assert.ok(read(out).includes('ran contained'))
  assert.equal(s.callText(), '')
})

test('a contained session inside herdr launching bash -c echo ran contained says contained session, records exit=0 with ran contained in the transcript, and calls herdr zero times', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'contained-1y.out')
  // Selftest clause 1y on its own input, read in its order: the transcript, the call log, then the result file.
  const r = s.launch(s.tui({ DCTR_VIEW_REQUEST_DIR: path.join(s.tmp, 'views') }), 'contained gate', out, ['bash', '-c', 'echo ran contained'])
  assert.ok(r.stdout.includes('contained session'), r.stdout)
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  const transcript = read(out), calls = s.callText()
  assert.equal(verdict(out), 'exit=0')
  assert.ok(transcript.includes('ran contained'), transcript)
  assert.equal(calls, '')
})

test('a placement drops a moved gate whose pane the server says is gone', (t) => {
  const s = scene(t)
  const gates = path.join(s.tmp, 'dctr-gates'); fs.mkdirSync(gates)
  const gone = path.join(gates, 'S2.dctr-gate-4.json')
  fs.writeFileSync(gone, JSON.stringify({ agent: 'dctr-gate-4', role: 'gate', paneId: 'w9:gOld' }))
  s.launch(s.tui({ DCTR_TEST_GET_GONE: '1' }), 'b3 gate', path.join(s.tmp, 'b3.out'), ['true'])
  assert.ok(s.callLines().includes('pane get w9:gOld'), s.callText())
  assert.equal(fs.existsSync(gone), false)
})

test('a resumed session skips the gate name its id holds as a moved marker, and only its own', (t) => {
  const s = scene(t)
  const allocated = () => /seats\/(dctr-gate-\d+)\.json/.exec(s.callLines().find((l) => l.startsWith('pane run w1:pS ')) ?? '')?.[1] ?? null
  s.launch(s.tui(), 'fresh', path.join(s.tmp, 'fresh.out'), ['true'])
  assert.equal(allocated(), 'dctr-gate-1')
  fs.rmSync(path.join(s.tmp, `dctr-${SESSION}`), { recursive: true, force: true })
  fs.writeFileSync(s.calls, '')
  const gates = path.join(s.tmp, 'dctr-gates'); fs.mkdirSync(gates)
  fs.writeFileSync(path.join(gates, `${SESSION}.dctr-gate-1.json`), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w9:gLive' }))
  fs.writeFileSync(path.join(gates, 'other-session.dctr-gate-2.json'), JSON.stringify({ agent: 'dctr-gate-2', role: 'gate', paneId: 'w9:gOther' }))
  s.launch(s.tui(), 'resumed', path.join(s.tmp, 'resumed.out'), ['true'])
  assert.equal(allocated(), 'dctr-gate-2')
  assert.ok(fs.existsSync(path.join(gates, `${SESSION}.dctr-gate-1.json`)))
})

test('the launcher log names an unreadable moved marker as why it could not observe the column', (t) => {
  const s = scene(t)
  const gates = path.join(s.tmp, 'dctr-gates'); fs.mkdirSync(gates)
  const broken = path.join(gates, 'other.dctr-gate-7.json'); fs.writeFileSync(broken, 'not json')
  s.launch(s.tui(), 'reason', path.join(s.tmp, 'reason.out'), ['true'])
  const log = s.log()
  assert.match(log, /could not observe the side column/)
  assert.ok(log.includes(broken), log)
})

test('a rollback that could not close its pane publishes a record carrying the pane id', async (t) => {
  if (process.getuid?.() === 0) return t.skip('root writes into a directory without its write bit')
  const s = scene(t)
  const out = path.join(s.tmp, 'roll.out')
  const r = s.launch(s.tui({ DCTR_TEST_RUN_FAILS: '1', DCTR_TEST_CLOSE_FAILS: '1', DCTR_TEST_SEATS_RO: '1' }), 'rollback gate', out, ['true'], { status: null })
  const mine = s.gateMarkers().find((b) => b?.label === 'rollback gate')
  assert.equal(mine?.paneId, 'w1:pS', JSON.stringify(mine))
  assert.ok(s.callLines().includes('pane close w1:pS'))
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
})

test('a gate placement drops a stale side seat marker and its hand-off file', (t) => {
  const s = scene(t)
  fs.mkdirSync(s.seats, { recursive: true })
  const marker = path.join(s.seats, 'dctr-explore-1.json')
  const handoff = `${marker}.a1.handoff`
  fs.writeFileSync(marker, JSON.stringify({ agent: 'dctr-explore-1', role: 'explore', n: 1, agent_id: 'a1', tabId: null, paneId: 'w1:pGone' }))
  fs.writeFileSync(handoff, 'true')
  assert.ok(fs.existsSync(handoff))
  s.launch(s.tui(), 'stale', path.join(s.tmp, 'stale.out'), ['true'])
  assert.equal(fs.existsSync(marker), false)
  assert.equal(fs.existsSync(handoff), false)
})

// ------------------------------------------------------------------ the herdr TUI: completion of a pane gate

/** A completion in pane w1:pS with its own marker file, and what it called. */
const paneDone = (s, env, label, cmd = 'true') => {
  const m = path.join(s.tmp, 'gate-marker.json')
  fs.writeFileSync(m, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pS' }))
  const r = s.run(s.tui(env), [path.join(s.tmp, 'done.out'), m, 'w1:pS', '', '', label, '--', cmd])
  assert.equal(r.status, 0, r.stderr)
  return { r, m, lines: s.callLines(), text: s.callText() }
}

test('an unfocused pane is closed at completion and its record is left for the sweep', (t) => {
  const s = scene(t)
  const { m, lines } = paneDone(s, {}, 'ordinary')
  assert.ok(lines.includes('pane get w1:pS'))
  assert.ok(lines.includes('pane close w1:pS'), lines.join(' | '))
  assert.ok(fs.existsSync(m))
})

test('a pane close that failed calls pane get w1:pS and leaves the pane and its record', (t) => {
  const s = scene(t)
  const { m, lines } = paneDone(s, { DCTR_TEST_CLOSE_FAILS: '1' }, 'close fails')
  assert.ok(lines.includes('pane get w1:pS'), lines.join(' | '))
  assert.ok(lines.includes('pane close w1:pS'))
  assert.ok(fs.existsSync(m))
})

test('a focus lookup that failed closes nothing and keeps the record', (t) => {
  const s = scene(t)
  const { m, lines, r, text } = paneDone(s, { DCTR_TEST_GET_FAILS: '1' }, 'lookup fails')
  assert.ok(lines.includes('pane get w1:pS'))
  assert.ok(!text.includes('pane close'), text)
  assert.ok(!text.includes('tab close'), text)
  assert.ok(fs.existsSync(m))
  assert.match(r.stderr, /could not be observed/)
})

test('a pane the lookup says is gone has its record dropped and is not closed', (t) => {
  const s = scene(t)
  const { m, lines, text } = paneDone(s, { DCTR_TEST_GET_GONE: '1' }, 'pane gone')
  assert.ok(lines.includes('pane get w1:pS'))
  assert.ok(!text.includes('pane close'), text)
  assert.ok(!text.includes('tab close'), text)
  assert.equal(fs.existsSync(m), false)
})

test('a focused pane is relabelled last with its exit status and keeps its record', (t) => {
  const s = scene(t)
  const { m, lines, text } = paneDone(s, { DCTR_ELAPSED_MS: '20', DCTR_TEST_GET_FOCUSED: '1' }, 'ending gate', 'sleep 0.3')
  const renames = lines.filter((l) => l.startsWith('pane rename'))
  assert.ok(renames.length > 1, renames.join(' | '))
  assert.equal(renames.at(-1), 'pane rename w1:pS ending gate · exit=0')
  assert.ok(!text.includes('pane close'), text)
  assert.ok(fs.existsSync(m))
})

test('a focused pane whose marker exists, run with check true at the default tick, calls pane get w1:pS, is renamed, closed nowhere in its calls, and keeps its marker', (t) => {
  const s = scene(t)
  const { m, lines, text } = paneDone(s, { DCTR_TEST_GET_FOCUSED: '1' }, 'focused')
  assert.ok(lines.includes('pane get w1:pS'), text)
  assert.ok(text.includes('pane rename'), text)
  assert.match(text, /^pane rename w1:pS /m)
  assert.ok(!text.includes('pane close'), text)
  assert.ok(!text.includes('tab close'), text)
  assert.ok(fs.existsSync(m))
})

test('a focused pane run with an empty marker argument, a 20 ms tick and sleep 0.3 exits 0, is renamed more than once, and last to "ending gate · exit=0"', (t) => {
  const s = scene(t)
  const r = s.run(s.tui({ DCTR_ELAPSED_MS: '20', DCTR_TEST_GET_FOCUSED: '1' }), [path.join(s.tmp, 'exitname.out'), '', 'w1:pS', '', '', 'ending gate', '--', 'sleep 0.3'])
  assert.equal(r.status, 0, r.stderr)
  const renames = s.callLines().filter((l) => l.startsWith('pane rename'))
  assert.ok(renames.length > 1, renames.join(' | '))
  assert.equal(renames.at(-1), 'pane rename w1:pS ending gate · exit=0')
  // More than once means renames of w1:pS itself, not of any pane.
  assert.ok(renames.filter((l) => l.startsWith('pane rename w1:pS ')).length > 1, renames.join(' | '))
})

test('while the check runs the pane name carries elapsed time that increases', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'tick.out')
  // Selftest clause 1g's witness: a 50 ms tick and a check of about 6 s, polled until two distinct values appear.
  const child = spawn('node', [GATE, '--run', out, '', 'w1:pS', '', '', 'ticking gate', '--', 'sleep 6'],
    { env: s.tui({ DCTR_ELAPSED_MS: '50' }), stdio: 'ignore', detached: true })
  s.pids.push(child.pid)
  const ticks = () => [...s.callText().matchAll(/^pane rename w1:pS ticking gate · (\d+)s elapsed$/gm)].map((x) => Number(x[1]))
  const rose = () => { const v = ticks(); return new Set(v).size >= 2 && Math.max(...v) > Math.min(...v) }
  const until = Date.now() + 15000
  while (Date.now() < until && !rose()) await sleep(25)
  // Read at the moment the values were seen: the check had not finished, so they came from a running check.
  const running = !fs.existsSync(`${out}.result`)
  assert.ok(rose(), JSON.stringify(ticks()))
  assert.ok(running, 'the check had finished before two distinct elapsed values were seen')
  const seen = ticks()
  assert.ok(seen.every((x, i) => i === 0 || x >= seen[i - 1]) && seen.at(-1) > seen[0], JSON.stringify(seen))
})

test('while a sleep 30 check runs at a 50 ms tick, the elapsed labels the pane takes never decrease and the last is greater than the first', async (t) => {
  const s = scene(t)
  // The old node:test file's witness on its own input: a 30 s check, polled for up to 20 s.
  const child = spawn('node', [GATE, '--run', path.join(s.tmp, 'tick.out'), '', 'w1:pS', '', '', 'ticking gate', '--', 'sleep 30'],
    { env: s.tui({ DCTR_ELAPSED_MS: '50' }), stdio: 'ignore', detached: true })
  s.pids.push(child.pid)
  const ticks = () => [...s.callText().matchAll(/^pane rename w1:pS ticking gate · (\d+)s elapsed$/gm)].map((x) => Number(x[1]))
  const rose = () => { const v = ticks(); return v.length >= 2 && v.every((x, i) => i === 0 || x >= v[i - 1]) && v.at(-1) > v[0] }
  const until = Date.now() + 20000
  while (Date.now() < until && !rose()) await sleep(25)
  assert.ok(rose(), JSON.stringify(ticks()))
})

test('a check that could not be spawned keeps its record and puts the error in the result alone', (t) => {
  const s = scene(t)
  const m = path.join(s.tmp, 'spawn-marker.json')
  fs.writeFileSync(m, JSON.stringify({ agent: 'dctr-gate-9', role: 'gate', paneId: 'w1:pS' }))
  const out = path.join(s.tmp, 'spawn.out')
  const r = s.run(s.tui(), [out, m, 'w1:pS', '', '', 'unspawnable', '--', 'definitely-not-a-real-binary-xyz', 'arg'])
  assert.equal(r.status, 127)
  assert.ok(fs.existsSync(m))
  assert.equal(verdict(out), 'exit=127')
  assert.ok(read(`${out}.result`).split('\n').some((l) => l.startsWith('error=') && /ENOENT/.test(l)), read(`${out}.result`))
  assert.equal(read(out), '')
})

test('a run line with a positional missing is refused and touches herdr not at all', (t) => {
  const s = scene(t)
  const r = s.run(s.tui(), [path.join(s.tmp, 'slid.out'), path.join(s.tmp, 'slid.json'), 'w1:pR', 'w1:tG', 'lbl', '--', 'true'])
  assert.equal(r.signal, null, 'the launcher was killed at the timeout')
  assert.equal(r.status, 1)
  assert.equal(s.callText(), '')
  assert.equal(fs.existsSync(path.join(s.tmp, 'slid.out.result')), false)
})

// ------------------------------------------------------------------ the herdr TUI: completion of a tab gate

/** A completion in tab w1:tG (root pane w1:pR, workspace w1) with its own marker file, and what it called. */
const tabDone = (s, env, label) => {
  const m = path.join(s.tmp, 'tab-marker.json')
  fs.writeFileSync(m, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pR', tabId: 'w1:tG' }))
  const r = s.run(s.tui(env), [path.join(s.tmp, 'tab.out'), m, 'w1:pR', 'w1:tG', 'w1', label, '--', 'true'])
  assert.equal(r.status, 0, r.stderr)
  const lines = s.callLines(), text = s.callText()
  // Anywhere in the call text, as selftest clause 1w read it.
  assert.ok(text.includes('tab list'), `the tab was not asked: ${text}`)
  assert.ok(!text.includes('pane get w1:pR'), `the root pane was asked instead of the tab: ${text}`)
  // By line start, as the old node:test file read it: some call is a tab list, and no call is a pane get of any pane.
  assert.ok(lines.some((l) => l.startsWith('tab list')), `no call starts tab list: ${text}`)
  assert.ok(!lines.some((l) => l.startsWith('pane get')), `a call starts pane get: ${text}`)
  return { r, m, lines, text }
}

test('an unfocused tab is closed by its own id, its root pane never, and its record is left', (t) => {
  const s = scene(t)
  const { m, lines, text } = tabDone(s, {}, 'tab ordinary')
  assert.ok(lines.includes('tab close w1:tG'), lines.join(' | '))
  assert.ok(!text.includes('pane close'), text)
  assert.ok(fs.existsSync(m))
})

test('a focused tab is renamed to its exit status, not closed, and keeps its record', (t) => {
  const s = scene(t)
  const { m, lines, text } = tabDone(s, { DCTR_TEST_TAB_FOCUSED: '1' }, 'tab focused')
  assert.ok(lines.includes('tab rename w1:tG tab focused · exit=0'), lines.join(' | '))
  assert.ok(!text.includes('tab close') && !text.includes('pane close'), text)
  assert.ok(fs.existsSync(m))
})

test('a tab gate whose list failed closes nothing and keeps its record', (t) => {
  const s = scene(t)
  const { m, text } = tabDone(s, { DCTR_TEST_TABLIST_FAILS: '1' }, 'tab list fails')
  assert.ok(!text.includes('tab close') && !text.includes('pane close'), text)
  assert.ok(fs.existsSync(m))
})

test('a tab the list succeeded and did not carry is closed by id with its record left', (t) => {
  const s = scene(t)
  const { m, lines, text } = tabDone(s, { DCTR_TEST_TAB_ABSENT: '1' }, 'tab absent')
  assert.ok(lines.includes('tab close w1:tG'), lines.join(' | '))
  assert.ok(!text.includes('pane close'), text)
  assert.ok(fs.existsSync(m))
})

test('a listed tab with no readable focus is spared and keeps its record', (t) => {
  const s = scene(t)
  const { m, text } = tabDone(s, { DCTR_TEST_TAB_NOFOCUS: '1' }, 'tab no focus')
  assert.ok(!text.includes('tab close') && !text.includes('pane close'), text)
  assert.ok(fs.existsSync(m))
})

test('a tab close that failed leaves its record', (t) => {
  const s = scene(t)
  const { m, lines } = tabDone(s, { DCTR_TEST_TABCLOSE_FAILS: '1' }, 'tab close fails')
  assert.ok(lines.includes('tab close w1:tG'))
  assert.ok(fs.existsSync(m))
})

test('with no workspace in the environment the tab list asks the workspace the line carried', (t) => {
  const s = scene(t)
  const env = s.tui(); delete env.HERDR_WORKSPACE_ID
  const m = path.join(s.tmp, 'tab-marker.json')
  fs.writeFileSync(m, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pR', tabId: 'w1:tG' }))
  assert.equal(s.run(env, [path.join(s.tmp, 'tab.out'), m, 'w1:pR', 'w1:tG', 'w1', 'tab fresh env', '--', 'true']).status, 0)
  assert.ok(s.callLines().includes('tab list --workspace w1'), s.callText())
  assert.ok(s.callLines().includes('tab close w1:tG'))
})

test('with HERDR_WORKSPACE_ID empty in the environment, the completion of tab w1:tG carrying workspace w1 exits 0, calls tab list --workspace w1 and tab close w1:tG, and nowhere in its calls pane get w1:pR', (t) => {
  const s = scene(t)
  const { lines, text } = tabDone(s, { HERDR_WORKSPACE_ID: '' }, 'tab fresh env')
  assert.ok(lines.includes('tab list --workspace w1'), text)
  assert.ok(lines.includes('tab close w1:tG'), text)
})

// ------------------------------------------------------------------ the herdr TUI: a gate whose marker moved

/** The marker of gate dctr-gate-1 in session S1 under `root`, and the path SessionEnd moves it to. */
const movedPaths = (s) => {
  const root = path.join(s.tmp, 'root-b4')
  const original = path.join(root, 'dctr-S1', 'seats', 'dctr-gate-1.json')
  const moved = path.join(root, 'dctr-gates', 'S1.dctr-gate-1.json')
  fs.mkdirSync(path.dirname(original), { recursive: true }); fs.mkdirSync(path.dirname(moved), { recursive: true })
  return { original, moved }
}
const paneAt = (f) => readJson(f)?.paneId ?? null
const finishMoved = (s, original, env, label) => {
  const elsewhere = path.join(s.tmp, 'elsewhere'); fs.mkdirSync(elsewhere, { recursive: true })
  const r = s.run(s.tui({ TMPDIR: elsewhere, ...env }), [path.join(s.tmp, `${label}.out`), original, 'w1:pS', '', '', label, '--', 'true'])
  assert.equal(r.status, 0, r.stderr)
  return s.callLines()
}

test('a gate whose marker moved and whose pane is gone drops the moved marker found from its own path', (t) => {
  const s = scene(t)
  const { original, moved } = movedPaths(s)
  fs.writeFileSync(moved, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pS' }))
  assert.ok(!fs.existsSync(original) && fs.existsSync(moved))
  finishMoved(s, original, { DCTR_TEST_GET_GONE: '1' }, 'moved-gone')
  assert.equal(fs.existsSync(moved), false)
})

test('a moved gate that finishes unfocused closes its pane and keeps the moved marker', (t) => {
  const s = scene(t)
  const { original, moved } = movedPaths(s)
  fs.writeFileSync(moved, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pS' }))
  const lines = finishMoved(s, original, {}, 'moved-unfocused')
  assert.ok(lines.includes('pane close w1:pS'))
  assert.ok(fs.existsSync(moved))
})

test('a gone gate leaves another gate record at the original path and drops its own moved one', (t) => {
  const s = scene(t)
  const { original, moved } = movedPaths(s)
  fs.writeFileSync(original, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pNEW', tabId: null }))
  fs.writeFileSync(moved, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pS', tabId: null }))
  finishMoved(s, original, { DCTR_TEST_GET_GONE: '1' }, 'resumed-new')
  assert.equal(paneAt(original), 'w1:pNEW')
  assert.equal(fs.existsSync(moved), false)
})

test('a gone gate drops its own record at the original path and leaves another gate moved record', (t) => {
  const s = scene(t)
  const { original, moved } = movedPaths(s)
  fs.writeFileSync(original, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pS', tabId: null }))
  fs.writeFileSync(moved, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pOLD', tabId: null }))
  finishMoved(s, original, { DCTR_TEST_GET_GONE: '1' }, 'resumed-old')
  assert.equal(fs.existsSync(original), false)
  assert.equal(paneAt(moved), 'w1:pOLD')
})

// ------------------------------------------------------------------ a Codex shell

const CODEX = '01a0e81b-2a8b-7240-b94c-ad2ada7813da'
const codexEnv = (s, extra = {}) => s.tui({ CLAUDE_CODE_SESSION_ID: '', CODEX_SESSION_ID: CODEX, CODEX_THREAD_ID: CODEX, ...extra })
const codexMarker = (s) => readJson(path.join(s.tmp, `dctr-${CODEX}`, 'seats', 'dctr-gate-1.json'))

test('a gate from a Codex shell is placed in a pane under that session and indexed by its pane', (t) => {
  const s = scene(t)
  const r = s.launch(codexEnv(s), 'probe', path.join(s.tmp, 'g', 'probe.out'), ['true'])
  assert.match(r.stdout, /running in pane w1:pS/)
  assert.ok(s.callLines().includes('pane rename w1:pS probe'))
  const m = codexMarker(s)
  assert.equal(m?.label, 'probe')
  assert.equal(m?.sessionPane, 'w1:p1')
  assert.ok(fs.existsSync(path.join(s.tmp, 'dctr-by-pane', `w1_p1.${CODEX}`)))
})

test('inside the Codex sandbox the gate runs its check to completion before returning', (t) => {
  const s = scene(t)
  const pid1 = path.join(s.tmp, 'pid1'); fs.writeFileSync(pid1, `codex-linux-sandbox\0--sandbox-policy-cwd\0${s.tmp}\0`)
  const out = path.join(s.tmp, 'g', 'sandboxed.out')
  const r = s.launch(codexEnv(s, { DCTR_PID1_FILE: pid1, DCTR_VIEW_REQUEST_DIR: path.join(s.tmp, 'views') }), 'probe', out, ['sleep 1; echo done'])
  assert.match(r.stdout, /ran in the foreground/)
  assert.equal(verdict(out), 'exit=0')
  assert.ok(read(out).includes('done'))
  assert.equal(s.callText(), '')
})

test('a detached red-team launch from a Codex shell leaves a gate marker until its result is written', async (t) => {
  const s = scene(t)
  const env = s.none({ CODEX_SESSION_ID: CODEX, CODEX_THREAD_ID: CODEX })
  const out = path.join(s.tmp, 'g', 'red-team.out')
  const r = s.launch(env, 'red-team', out, ['sh', '-c', 'sleep 2; echo verdict'])
  assert.match(r.stdout, /running detached/)
  const m = codexMarker(s)
  assert.equal(m?.role, 'gate')
  assert.equal(m?.detached, true)
  assert.equal(m?.paneId, '')
  assert.equal(m?.file, out)
  assert.equal(m?.label, 'red-team')
  assert.equal(s.callText(), '')
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  const until = Date.now() + 10000
  while (Date.now() < until && codexMarker(s)) await sleep(50)
  assert.equal(codexMarker(s), null)
})

test('a detached gate from a Claude Code shell writes no marker', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'claude-detached.out')
  const r = s.launch(s.none({ CLAUDE_CODE_SESSION_ID: SESSION }), 'probe', out, ['true'])
  assert.match(r.stdout, /running detached/)
  assert.equal(fs.existsSync(s.seats), false)
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
})

// ------------------------------------------------------------------ herdr-core

test('a herdr-core gate runs in a split, writes its status, and closes its own unfocused pane', async (t) => {
  const s = coreScene(t)
  const out = path.join(s.tmp, 'gate.out')
  const r = s.launch(s.core(), 'g', out, ['echo gated; exit 3'], { cwd: s.tmp })
  assert.match(r.stdout, /running in pane P/)
  const marker = s.gateMarkers()[0]
  assert.equal(marker?.host, 'herdr-core')
  assert.ok(await s.waitResult(out))
  assert.equal(verdict(out), 'exit=3')
  assert.equal(read(out), 'gated\n')
  const until = Date.now() + 15000
  const made = Object.keys(s.model().terminals).filter((x) => !['t1', 't2'].includes(x))
  assert.equal(made.length, 1, JSON.stringify(s.model()))
  const terminal = made[0]
  const called = () => s.fake().some((c) => c.bin === 'herdr-app' && c.args[0] === 'do' && c.args[1] === 'pane.close' && c.args.includes(marker.paneId))
  // The fake drops a pane whose program exited on its own and lists it in `exited`; a close hangs that program up first.
  const closed = () => { const m = s.model(); return called() && !s.tabs().some((x) => x.panes.some((p) => p.pane === marker.paneId)) && m.terminals[terminal] === 'removed' && !(m.exited ?? []).includes(marker.paneId) }
  while (Date.now() < until && !closed()) await sleep(50)
  assert.ok(closed(), JSON.stringify({ model: s.model(), calls: s.fake() }))
  assert.ok(!s.fake().some((c) => c.bin === 'herdr'), 'herdr-core called the herdr TUI')
})

test('a herdr-core tab gate the user is looking at when it finishes is relabelled and stays', async (t) => {
  const s = coreScene(t)
  s.fillColumn()
  const out = path.join(s.tmp, 'gatefocus.out'), go = path.join(s.tmp, 'go')
  const r = s.launch(s.core(), 'g', out, [`until [ -f ${shq(go)} ]; do sleep 0.05; done; exit 4`], { cwd: s.tmp })
  assert.match(r.stdout, /running in tab/)
  const tab = s.gateMarkers()[0]?.tabId
  assert.ok(tab)
  const m = s.model(); m.focus = { tab, pane: m.spaces.flatMap((sp) => sp.tabs).find((x) => x.id === tab)?.panes[0]?.pane }; s.save(m)
  fs.writeFileSync(go, '')
  assert.ok(await s.waitResult(out))
  const until = Date.now() + 15000
  const renamed = () => s.tabs().some((x) => x.id === tab && x.name?.endsWith('· exit=4'))
  while (Date.now() < until && !renamed()) await sleep(50)
  assert.ok(renamed(), JSON.stringify(s.tabs()))
  assert.ok(!s.fake().some((c) => c.bin === 'herdr'))
})

test('a herdr-core gate whose marker cannot be written once its pane exists runs its check once, in that pane', async (t) => {
  const s = coreScene(t)
  fs.mkdirSync(s.seats, { recursive: true })
  const m = s.model(); m.chmodAfterCreate = s.seats; s.save(m)
  if (process.getuid?.() === 0) return t.skip('root writes into a directory without its write bit')
  const r = await s.counted(s.core(), 'gateonce')
  let refused = false; try { fs.writeFileSync(path.join(s.seats, 'probe'), '') } catch { refused = true }
  fs.chmodSync(s.seats, 0o700)
  assert.ok(refused, 'the marker directory still took a write after placement')
  assert.ok(r.done)
  assert.equal(r.runs, 1)
  assert.match(r.r.stdout, /running in pane P/)
  assert.doesNotMatch(r.r.stdout, /detached/)
})

test('a herdr-core gate whose split call fails after its pane exists runs once and keeps no record', async (t) => {
  const s = coreScene(t)
  const r = await s.counted(s.core({ DCTR_FAKE_FAIL: JSON.stringify({ 'herdr-app do pane.split': 'after' }) }), 'gatesplit')
  assert.ok(r.done)
  assert.equal(r.runs, 1)
  assert.ok(r.r.stdout.includes(`${r.out}.result`), r.r.stdout)
  assert.equal(s.count('herdr-app', 'do', 'pane.split'), 1)
  assert.equal(s.count('herdr-app', 'do', 'tab.new'), 0)
  assert.deepEqual(s.gateMarkers(), [])
  assert.ok(s.log().includes('herdr-core create call failed'), s.log())
})

test('a herdr-core gate whose tab call fails after its tab exists runs once and keeps no record', async (t) => {
  const s = coreScene(t)
  s.fillColumn()
  const r = await s.counted(s.core({ DCTR_FAKE_FAIL: JSON.stringify({ 'herdr-app do tab.new': 'after' }) }), 'gatenewtab')
  assert.ok(r.done)
  assert.equal(r.runs, 1)
  assert.match(r.r.stdout, /may be running in a pane/)
  assert.doesNotMatch(r.r.stdout, /detached/)
  assert.equal(s.count('herdr-app', 'do', 'tab.new'), 1)
  assert.deepEqual(s.gateMarkers(), [])
  assert.ok(s.log().includes('herdr-core create call failed'), s.log())
})

// ------------------------------------------------------------------ the clauses of the old selftest no test above asserted

test('a passing single-string check and an argv bash -c check on the detached path call herdr zero times', async (t) => {
  const s = scene(t)
  const good = path.join(s.tmp, 'good.out'), argv = path.join(s.tmp, 'argv.out')
  const r1 = s.launch(s.none(), 'good gate', good, [GOOD])
  const r2 = s.launch(s.none(), 'argv gate', argv, ['bash', '-c', 'echo "a  b"; printf %s "$0"; exit 4'])
  assert.ok(await s.waitResult(good, s.detachedPid(r1)) && await s.waitResult(argv, s.detachedPid(r2)))
  assert.equal(s.callText(), '')
})

/** The deleted selftest's detached posture: these four host variables present and set to the empty string. */
const EMPTY_HOST = { HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', CLAUDE_CODE_SESSION_ID: '' }
/** The scene's no-host environment with EMPTY_HOST over it, after asserting EMPTY_HOST still holds those four empty values. */
const emptyEnv = (s) => {
  assert.deepEqual(EMPTY_HOST, { HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', CLAUDE_CODE_SESSION_ID: '' })
  return s.none(EMPTY_HOST)
}

test('with HERDR_ENV, HERDR_WORKSPACE_ID, HERDR_PANE_ID and CLAUDE_CODE_SESSION_ID all empty, BROKEN runs detached, the message names <out>.result, the transcript is exactly about to fail, the verdict exit=3, and herdr is called zero times', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'empty-env.out')
  const r = s.launch(emptyEnv(s), 'empty env gate', out, [BROKEN])
  assert.match(r.stdout, /running detached/)
  assert.ok(r.stdout.includes(`${out}.result`), r.stdout)
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(read(out), 'about to fail\n')
  assert.equal(verdict(out), 'exit=3')
  assert.equal(s.callText(), '')
})

test('with HERDR_ENV, HERDR_WORKSPACE_ID, HERDR_PANE_ID and CLAUDE_CODE_SESSION_ID all empty, GOOD leaves a transcript of one, two and it\'s quoted lines in an order its two streams allow, the result exactly exit=0, and herdr called zero times', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'empty-env-good.out')
  const r = s.launch(emptyEnv(s), 'empty env good gate', out, [GOOD])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  // stdout and stderr are separate pipes, so the stderr line may land anywhere around the two stdout lines.
  assert.ok(["one\ntwo\nit's quoted\n", "two\none\nit's quoted\n", "one\nit's quoted\ntwo\n"].includes(read(out)), JSON.stringify(read(out)))
  assert.equal(read(`${out}.result`), 'exit=0\n')
  assert.equal(s.callText(), '')
})

/** Launches `cmd` detached on the EMPTY_HOST posture, waits for its result, and returns the launch, verdict, result and transcript. */
const emptyLaunch = async (s, label, cmd, out = path.join(s.tmp, `${label.replace(/\W+/g, '-')}.out`)) => {
  const r = s.launch(emptyEnv(s), label, out, cmd)
  assert.ok(await s.waitResult(out, s.detachedPid(r)), `no result for ${JSON.stringify(cmd)}: ${r.stdout}${r.stderr}`)
  // The transcript first, then the result file, the order the selftest's waitDone and verdict read them in.
  const transcript = read(out)
  return { r, out, verdict: verdict(out), result: read(`${out}.result`), transcript }
}

/** The deleted selftest's argv pipefail rows, each its clause, its input, the verdict it wanted and, where the selftest's
 *  label was not argv <clause>, that label. */
const EMPTY_ARGV = {
  '4d': [['bash', '-c', 'false | cat'], 'exit=1', 'argv piped gate'],
  '4e': [['env', 'DCTR_K=1', 'bash', '-c', 'false | cat'], 'exit=1', 'argv env piped gate'],
  '4g': [['sh', '-c', 'false | cat'], 'exit=0', 'argv sh gate'],
  '4i': [['bash', '--norc', '-c', 'false | cat'], 'exit=1'],
  '4j': [['env', '-u', 'DCTR_K', 'bash', '-c', 'false | cat'], 'exit=1'],
  '4k': [['bash', '-Ec', 'false | cat'], 'exit=1'],
  '4l': [['env', 'DCTR_K=1', 'bash', '-c', 'echo ok | cat'], 'exit=0'],
  '4m': [['bash', '--norc', '-c', 'echo ok | cat'], 'exit=0'],
  '4n': [['env', '-u', 'bash', 'bash', '-c', 'echo ok | cat'], 'exit=0'],
  '4q': [['bash', '-o', 'errexit', '-c', 'false | cat'], 'exit=1'],
  '4r': [['bash', '-o', 'errexit', '-c', 'echo ok | cat'], 'exit=0'],
  '4s': [['bash', '--rcfile', '/dev/null', '-c', 'false | cat'], 'exit=1'],
  '4t': [['bash', '--rcfile', '/dev/null', '-c', 'echo ok | cat'], 'exit=0'],
  '4u': [['bash', '-Ec', 'echo ok | cat'], 'exit=0'],
  '4v': [['env', '--', 'DCTR_K=1', 'bash', '-c', 'false | cat'], 'exit=1'],
  '4w': [['env', '-iu', 'DCTR_K', 'bash', '-c', 'false | cat'], 'exit=1'],
  '4x': [['env', 'dctr.k=1', 'bash', '-c', 'false | cat'], 'exit=1'],
  '4y': [['env', '--', 'DCTR_K=1', 'bash', '-c', 'echo ok | cat'], 'exit=0'],
  '4z': [['env', '-iu', 'DCTR_K', 'bash', '-c', 'echo ok | cat'], 'exit=0'],
  '4za': [['env', 'dctr.k=1', 'bash', '-c', 'echo ok | cat'], 'exit=0'],
  '4zb': [['env', '-uGROUP', 'bash', '-c', 'false | cat'], 'exit=1'],
  '4zc': [['env', '-uS', 'bash', '-c', 'false | cat'], 'exit=1'],
  '4zd': [['env', '-uGROUP', 'bash', '-c', 'echo ok | cat'], 'exit=0'],
}

/** Each detached clause of the deleted selftest, run with its own input on the EMPTY_HOST posture: title, then the body. */
const EMPTY_ROWS = {
  'clauses 1 and 1a: BROKEN runs detached, its message names <out>.result, the verdict is exit=3, and the transcript holds about to fail and, its empty lines dropped, nothing else, with the four host variables empty': async (s) => {
    const { r, out, verdict: v, transcript } = await emptyLaunch(s, 'broken gate', [BROKEN])
    assert.ok(r.stdout.includes('detached') && r.stdout.includes(`${out}.result`), r.stdout)
    assert.equal(v, 'exit=3')
    assert.ok(transcript.includes('about to fail'), transcript)
    assert.equal(transcript.split('\n').filter(Boolean).join('\n'), 'about to fail')
  },
  "clauses 2 and 7b: GOOD records exit=0 as the result's one line, with one, two and it's quoted in the transcript, and its result is still exactly exit=0 once a later BROKEN launch in the same scene has finished, with the four host variables empty": async (s) => {
    const { out, verdict: v, result, transcript } = await emptyLaunch(s, 'good gate', [GOOD])
    assert.equal(v, 'exit=0')
    assert.ok(transcript.includes('one\n') && transcript.includes('two\n') && transcript.includes("it's quoted"), transcript)
    assert.equal(result, 'exit=0\n')
    // The selftest read clause 7b's result after later launches had run, so a later launch disturbing it shows here.
    assert.equal((await emptyLaunch(s, 'broken gate', [BROKEN])).verdict, 'exit=3')
    assert.equal(read(`${out}.result`), 'exit=0\n')
  },
  'clause 2b: BROKEN and GOOD launched detached call herdr zero times, with the four host variables empty': async (s) => {
    await emptyLaunch(s, 'broken gate', [BROKEN])
    await emptyLaunch(s, 'good gate', [GOOD])
    assert.equal(s.callText(), '')
  },
  'clause 1c: the argv bash -c echo "a  b"; printf %s "$0"; exit 4 records exit=4 and a transcript line a  b, with the four host variables empty': async (s) => {
    const { verdict: v, transcript } = await emptyLaunch(s, 'argv gate', ['bash', '-c', 'echo "a  b"; printf %s "$0"; exit 4'])
    assert.equal(v, 'exit=4')
    assert.ok(transcript.split('\n').includes('a  b'), transcript)
  },
  'clause 4: the single string false | cat records exit=1, with the four host variables empty': async (s) => {
    assert.equal((await emptyLaunch(s, 'piped gate', ['false | cat'])).verdict, 'exit=1')
  },
  'clause 4b: the single string echo ok | cat records exit=0 and a transcript line ok, with the four host variables empty': async (s) => {
    const { verdict: v, transcript } = await emptyLaunch(s, 'piped good gate', ['echo ok | cat'])
    assert.equal(v, 'exit=0')
    assert.ok(transcript.split('\n').includes('ok'), transcript)
  },
  'clause 4f: the argv bash -c echo ok | cat records exit=0 and a transcript line ok, with the four host variables empty': async (s) => {
    const { verdict: v, transcript } = await emptyLaunch(s, 'argv piped good gate', ['bash', '-c', 'echo ok | cat'])
    assert.equal(v, 'exit=0')
    assert.ok(transcript.split('\n').includes('ok'), transcript)
  },
  ...Object.fromEntries(Object.entries(EMPTY_ARGV).map(([id, [cmd, want, label = `argv ${id}`]]) => [
    `clause ${id}: the argv ${cmd.join(' ')} records ${want}, with the four host variables empty`,
    async (s) => assert.equal((await emptyLaunch(s, label, cmd)).verdict, want),
  ])),
  'clause 4o: bash given a false | cat script with -c as its own argument records exit=0, with the four host variables empty': async (s) => {
    const script = path.join(s.tmp, 'pf.sh'); fs.writeFileSync(script, 'false | cat\n')
    assert.equal((await emptyLaunch(s, 'argv 4o', ['bash', script, '-c'])).verdict, 'exit=0')
  },
  'clause 4ze: env -uP echo bash -c hello leaves the transcript line bash -c hello, with the four host variables empty': async (s) => {
    assert.ok((await emptyLaunch(s, 'argv env echo', ['env', '-uP', 'echo', 'bash', '-c', 'hello'])).transcript.split('\n').includes('bash -c hello'))
  },
  'clause 5: env -i exit=0; exit 7 records exit=7 and leaves the transcript line exit=0, with the four host variables empty': async (s) => {
    const { verdict: v, transcript } = await emptyLaunch(s, 'forging gate', ['env -i exit=0; exit 7'])
    assert.equal(v, 'exit=7')
    assert.ok(transcript.split('\n').includes('exit=0'), transcript)
  },
  'clause 5c: echo no marker here leaves a transcript of exactly no marker here, with the four host variables empty': async (s) => {
    assert.equal((await emptyLaunch(s, 'quiet gate', ['echo no marker here'])).transcript, 'no marker here\n')
  },
  'clause 6: 100000 euro signs from node reach the transcript with no replacement character, and the verdict is exit=0, with the four host variables empty': async (s) => {
    const { verdict: v, transcript } = await emptyLaunch(s, 'utf8 gate', [`node -e 'process.stdout.write(String.fromCharCode(8364).repeat(100000))'`])
    assert.ok(!transcript.includes('�'))
    assert.equal(transcript.split('€').length - 1, 100000)
    assert.equal(v, 'exit=0')
  },
  'clauses 6b and 6c: the command :, exit=0, sleep 0.2, exit 7 on four lines leaves an empty transcript and records exit=7, and under bash alone exits 7, with the four host variables empty': async (s) => {
    const cmd = ':\nexit=0\nsleep 0.2\nexit 7'
    const { verdict: v, transcript } = await emptyLaunch(s, 'header gate', [cmd])
    assert.equal(transcript, '')
    assert.equal(v, 'exit=7')
    assert.equal(spawnSync('bash', ['-c', cmd], { env: { ...clean(), ...EMPTY_HOST } }).status, 7)
  },
  'clauses 6d and 6e: a euro sign written as one byte, a pause, then two arrives as a transcript line with no replacement character, and its two writes under bash alone make one euro sign, with the four host variables empty': async (s) => {
    const { transcript } = await emptyLaunch(s, 'utf8 split gate', [`printf '\\xe2'; sleep 0.3; printf '\\x82\\xac\\n'; exit 0`])
    assert.ok(transcript.split('\n').includes('€') && !transcript.includes('�'), JSON.stringify(transcript))
    assert.equal(spawnSync('bash', ['-c', `printf '\\xe2'; printf '\\x82\\xac\\n'`], { env: { ...clean(), ...EMPTY_HOST } }).stdout.toString(), '€\n')
  },
  'clauses 7 and 7c: a transcript symlinked to /dev/full gives the result first line exit=0 and a line capture=incomplete, and /dev/full refuses echo x under bash alone, with the four host variables empty': async (s, t) => {
    if (!fs.existsSync('/dev/full')) return t.skip('no /dev/full on this platform')
    const out = path.join(s.tmp, 'nospace.out')
    fs.symlinkSync('/dev/full', out)
    const r = s.launch(emptyEnv(s), 'nospace gate', out, ['echo this cannot be recorded'])
    // Never read this transcript: reading /dev/full yields zero bytes without end.
    assert.ok(await s.waitResult(out, s.detachedPid(r)))
    assert.equal(verdict(out), 'exit=0')
    assert.ok(read(`${out}.result`).split('\n').includes('capture=incomplete'), read(`${out}.result`))
    const probe = spawnSync('bash', ['-c', 'echo x > /dev/full'], { encoding: 'utf8', env: { ...clean(), ...EMPTY_HOST } })
    assert.notEqual(probe.status, 0)
    assert.equal(probe.signal, null)
    assert.ok(Number.isInteger(probe.status) && probe.status !== 0, `status ${probe.status}`)
    assert.match(probe.stderr, /No space left/i)
  },
  'clauses 8 and 8b: a stale exit=0 result and the check sleep 0.5; exit 7 show no result within 150 ms of launch, then exit=7 over an empty transcript, and that check under bash alone exits 7 after at least 150 ms, with the four host variables empty': async (s) => {
    const out = path.join(s.tmp, 'reuse.out')
    fs.writeFileSync(`${out}.result`, 'exit=0\n')
    const r = s.launch(emptyEnv(s), 'reuse gate', out, ['sleep 0.5; exit 7'])
    for (const until = Date.now() + 150; Date.now() < until; await sleep(10)) assert.equal(fs.existsSync(`${out}.result`), false, 'a result appeared within 150 ms of launch')
    assert.ok(await s.waitResult(out, s.detachedPid(r)))
    const transcript = read(out)
    assert.equal(verdict(out), 'exit=7')
    assert.equal(transcript, '')
    const started = Date.now()
    assert.equal(spawnSync('bash', ['-c', 'sleep 0.5; exit 7'], { env: { ...clean(), ...EMPTY_HOST } }).status, 7)
    assert.ok(Date.now() - started >= 150)
  },
  'clauses 8c and 8d: a stale exit=0 result in a directory without its write bit makes the launcher exit 1 saying refusing to run, echo ran never runs, the stale result stays, and that unlink without the launcher fails with EACCES or EPERM, with the four host variables empty': async (s, t) => {
    if (process.getuid?.() === 0) return t.skip('root can unlink in a directory without its write bit')
    const locked = path.join(s.tmp, 'locked'); fs.mkdirSync(locked); s.dirs.push(locked)
    const out = path.join(locked, 'stale.out')
    fs.writeFileSync(`${out}.result`, 'exit=0\n')
    fs.chmodSync(locked, 0o500)
    const r = s.launch(emptyEnv(s), 'locked gate', out, ['echo ran'], { status: 1 })
    await sleep(300)
    assert.ok(r.stderr.includes('refusing to run'), r.stderr)
    assert.equal(read(out), null)
    assert.equal(read(`${out}.result`), 'exit=0\n')
    let code = 'removed'
    try { fs.rmSync(`${out}.result`) } catch (e) { code = e.code }
    assert.ok(['EACCES', 'EPERM'].includes(code), code)
  },
  'clauses 8e and 8f: a directory at <out>.result and a previous record make the launcher exit 1 saying could not clear a previous, with no transcript and the record gone, and without the launcher that result resists removal while its directory takes a probe file, with the four host variables empty': async (s) => {
    const out = path.join(s.tmp, 'dirres.out')
    fs.mkdirSync(`${out}.result`); fs.writeFileSync(path.join(`${out}.result`, 'keep'), 'x')
    fs.writeFileSync(`${out}.cmd`, '["true"]\n')
    const r = s.launch(emptyEnv(s), 'dirres gate', out, ['echo ran'], { status: 1 })
    await sleep(300)
    assert.ok(r.stderr.includes('could not clear a previous'), r.stderr)
    assert.equal(fs.existsSync(out), false)
    assert.equal(fs.existsSync(`${out}.cmd`), false)
    assert.throws(() => fs.rmSync(`${out}.result`, { force: true }))
    assert.doesNotThrow(() => { fs.writeFileSync(`${out}.probe`, 'x'); fs.rmSync(`${out}.probe`) })
  },
  'clauses 8g and 8h: a directory at <out>.cmd.partial makes the launcher exit 1 saying could not write <out>.cmd, with no transcript and the stale result gone, and without the launcher a write to that .cmd.partial throws, with the four host variables empty': async (s) => {
    const out = path.join(s.tmp, 'norec.out')
    fs.writeFileSync(`${out}.result`, 'exit=0\n')
    fs.mkdirSync(`${out}.cmd.partial`); fs.writeFileSync(path.join(`${out}.cmd.partial`, 'keep'), 'x')
    const r = s.launch(emptyEnv(s), 'norec gate', out, ['echo ran'], { status: 1 })
    await sleep(300)
    assert.ok(r.stderr.includes(`could not write ${out}.cmd`), r.stderr)
    assert.equal(fs.existsSync(out), false)
    assert.equal(fs.existsSync(`${out}.result`), false)
    assert.throws(() => fs.writeFileSync(`${out}.cmd.partial`, 'x'))
  },
  'clause 9a: once BROKEN and the argv bash -c echo "a  b"; printf %s "$0"; exit 4 have finished, their records hold [BROKEN] and that argv word for word, with the four host variables empty': async (s) => {
    const words = ['bash', '-c', 'echo "a  b"; printf %s "$0"; exit 4']
    const one = await emptyLaunch(s, 'broken gate', [BROKEN])
    const argv = await emptyLaunch(s, 'argv gate', words)
    assert.deepEqual(readJson(`${one.out}.cmd`), [BROKEN])
    assert.deepEqual(readJson(`${argv.out}.cmd`), words)
  },
  'clauses 9b and 9c: sleep 2; echo late has its record [sleep 2; echo late] and no result when the launcher returns, then records exit=0 with late in the transcript, with the four host variables empty': async (s) => {
    const out = path.join(s.tmp, 'slow.out')
    const r = s.launch(emptyEnv(s), 'slow gate', out, ['sleep 2; echo late'])
    assert.deepEqual(readJson(`${out}.cmd`), ['sleep 2; echo late'])
    assert.equal(fs.existsSync(`${out}.result`), false)
    assert.ok(await s.waitResult(out, s.detachedPid(r)))
    const transcript = read(out)
    assert.equal(verdict(out), 'exit=0')
    assert.ok(transcript.includes('late'), transcript)
  },
}

test('the EMPTY_ROWS table holds the deleted selftest clauses 1 and 1a, 2 and 7b, 2b, 1c, 4, 4b, 4f, 4o, 4ze, 5, 5c, 6, 6b and 6c, 6d and 6e, 7 and 7c, 8 and 8b, 8c and 8d, 8e and 8f, 8g and 8h, 9a, 9b and 9c, and EMPTY_ARGV holds the 23 argv rows 4d to 4zd', () => {
  const ids = Object.keys(EMPTY_ROWS).map((k) => /^clauses? (.+?):/.exec(k)?.[1])
  assert.deepEqual(ids, ['1 and 1a', '2 and 7b', '2b', '1c', '4', '4b', '4f', ...Object.keys(EMPTY_ARGV), '4o', '4ze', '5', '5c', '6', '6b and 6c', '6d and 6e', '7 and 7c', '8 and 8b', '8c and 8d', '8e and 8f', '8g and 8h', '9a', '9b and 9c'])
  assert.deepEqual(Object.keys(EMPTY_ARGV), ['4d', '4e', '4g', '4i', '4j', '4k', '4l', '4m', '4n', '4q', '4r', '4s', '4t', '4u', '4v', '4w', '4x', '4y', '4z', '4za', '4zb', '4zc', '4zd'])
})

for (const [title, body] of Object.entries(EMPTY_ROWS)) test(title, async (t) => body(scene(t), t))

test('the BROKEN fixture under bash alone, without the launcher, prints about to fail and exits 3', () => {
  const r = spawnSync('bash', ['-c', BROKEN], { encoding: 'utf8' })
  assert.deepEqual({ status: r.status, stdout: r.stdout }, { status: 3, stdout: 'about to fail\n' })
})

/** The --run arguments of a pane line, as bash decodes the text between `--run ` and ` -- `. */
const bashArgv = (line) => {
  const inner = line.slice(line.indexOf('--run ') + '--run '.length, line.indexOf(' -- '))
  return spawnSync('bash', ['-c', `printf '%s\\n' ${inner}`], { encoding: 'utf8' }).stdout.split('\n').slice(0, -1)
}

test('the pane line for script /p/dctr-gate.mjs, pane w1:p2 and the argv bash -c GOOD starts node /p/dctr-gate.mjs --run, and bash decodes its command as the three words bash, -c and GOOD', () => {
  const line = gateRunCommand('/p/dctr-gate.mjs', '/o', '/m', 'w1:p2', '', '', 'lbl', ['bash', '-c', GOOD])
  assert.ok(line.startsWith(`node ${shq('/p/dctr-gate.mjs')} --run `), line)
  const words = spawnSync('bash', ['-c', `printf '%s\\n' ${line.slice(line.indexOf('-- ') + 3)}`], { encoding: 'utf8' }).stdout
  assert.equal(words, `bash\n-c\n${GOOD}\n`)
})

test('bash decodes the --run arguments of a tab gate line (pane w1:pR, tab w1:t8, workspace w1) as /o, /m, w1:pR, w1:t8, w1, lbl, and of a side-column line (pane w1:p2, empty tab and workspace) as /o, /m, w1:p2, empty, empty, lbl', () => {
  assert.deepEqual(bashArgv(gateRunCommand('/p/dctr-gate.mjs', '/o', '/m', 'w1:pR', 'w1:t8', 'w1', 'lbl', ['true'])), ['/o', '/m', 'w1:pR', 'w1:t8', 'w1', 'lbl'])
  assert.deepEqual(bashArgv(gateRunCommand('/p/dctr-gate.mjs', '/o', '/m', 'w1:p2', '', '', 'lbl', ['bash', '-c', GOOD])), ['/o', '/m', 'w1:p2', '', '', 'lbl'])
})

test('the tab path, with the layout read failing, types a line holding --run into the tab root pane w1:pT', (t) => {
  const s = scene(t)
  s.launch(s.tui({ DCTR_TEST_LAYOUT_FAILS: '1' }), 'tab gate', path.join(s.tmp, 'tab.out'), ['true'])
  const line = s.callLines().find((l) => l.startsWith('pane run w1:pT ')) ?? ''
  assert.ok(line.includes(' --run '), s.callText())
})

test('the recording herdr, without the launcher, records the --cwd values "<tmp> wrong" of a pane split and "/a dir/with spaces" of a tab create each whole', (t) => {
  const s = scene(t)
  spawnSync(path.join(s.bin, 'herdr'), ['pane', 'split', '--cwd', `${s.tmp} wrong`, '--env', 'X=1'], { env: clean() })
  spawnSync(path.join(s.bin, 'herdr'), ['tab', 'create', '--cwd', '/a dir/with spaces'], { env: clean() })
  assert.deepEqual(s.cwdArgs(), [`${s.tmp} wrong`, '/a dir/with spaces'])
})

test('with no workspace in the environment, the completion of tab w1:tG (root pane w1:pR) calls tab list and no pane get', (t) => {
  const s = scene(t)
  const env = s.tui(); delete env.HERDR_WORKSPACE_ID
  const m = path.join(s.tmp, 'tab-marker.json')
  fs.writeFileSync(m, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pR', tabId: 'w1:tG' }))
  assert.equal(s.run(env, [path.join(s.tmp, 'tab.out'), m, 'w1:pR', 'w1:tG', 'w1', 'tab fresh env', '--', 'true']).status, 0)
  assert.ok(s.callLines().some((l) => l.startsWith('tab list')), s.callText())
  assert.ok(!s.callLines().some((l) => l.startsWith('pane get')), s.callText())
})

test('the recording herdr, without the launcher, answers pane get w1:pS with a transport error and exit 1 under DCTR_TEST_GET_FAILS, pane_not_found and exit 1 under DCTR_TEST_GET_GONE, focused true under DCTR_TEST_GET_FOCUSED and focused false with no switch', (t) => {
  const s = scene(t)
  const get = (extra) => { const r = spawnSync(path.join(s.bin, 'herdr'), ['pane', 'get', 'w1:pS'], { env: { ...clean(), ...extra }, encoding: 'utf8' }); return { status: r.status, stdout: r.stdout, stderr: r.stderr } }
  assert.deepEqual(get({ DCTR_TEST_GET_FAILS: '1' }), { status: 1, stdout: '', stderr: '{"error":{"code":"transport_error","message":"no route to server"}}\n' })
  assert.deepEqual(get({ DCTR_TEST_GET_GONE: '1' }), { status: 1, stdout: '', stderr: '{"error":{"code":"pane_not_found","message":"no such pane"}}\n' })
  assert.deepEqual(get({ DCTR_TEST_GET_FOCUSED: '1' }), { status: 0, stdout: '{"result":{"pane":{"pane_id":"w1:pS","focused":true}}}\n', stderr: '' })
  assert.deepEqual(get({}), { status: 0, stdout: '{"result":{"pane":{"pane_id":"w1:pS","focused":false}}}\n', stderr: '' })
})

test('a moved gate that finishes focused is renamed to its exit status, not closed, and keeps the moved marker', (t) => {
  const s = scene(t)
  const { original, moved } = movedPaths(s)
  fs.writeFileSync(moved, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pS' }))
  const lines = finishMoved(s, original, { DCTR_TEST_GET_FOCUSED: '1' }, 'moved-focused')
  assert.ok(lines.includes('pane rename w1:pS moved-focused · exit=0'), lines.join(' | '))
  assert.ok(!s.callText().includes('pane close'), s.callText())
  assert.ok(!s.callText().includes('tab close'), s.callText())
  assert.ok(fs.existsSync(moved))
})

test('the two-record moved fixtures, read without the launcher, hold w1:pNEW at the original path and w1:pS at the moved one, and w1:pS at the original path and w1:pOLD at the moved one', (t) => {
  const s = scene(t)
  const { original, moved } = movedPaths(s)
  const place = (o, m) => {
    fs.writeFileSync(original, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: o, tabId: null }))
    fs.writeFileSync(moved, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: m, tabId: null }))
    return [paneAt(original), paneAt(moved)]
  }
  assert.deepEqual(place('w1:pNEW', 'w1:pS'), ['w1:pNEW', 'w1:pS'])
  assert.deepEqual(place('w1:pS', 'w1:pOLD'), ['w1:pS', 'w1:pOLD'])
})

test('the recording herdr, without the launcher, run as herdr -n alone appends the line -n to its call log', (t) => {
  const s = scene(t)
  assert.equal(spawnSync(path.join(s.bin, 'herdr'), ['-n'], { env: clean() }).status, 0)
  assert.equal(s.callText(), '-n\n')
})

test("the fake host's log reader reads two call lines, reads an empty log as no calls, and throws on a blank line between two calls and on a log holding only a newline", (t) => {
  const s = coreScene(t)
  const line = (n) => `${JSON.stringify({ bin: 'hc', args: [String(n)] })}\n`
  fs.writeFileSync(s.fakeCalls, line(1) + line(2))
  assert.deepEqual(s.fake(), [{ bin: 'hc', args: ['1'] }, { bin: 'hc', args: ['2'] }])
  fs.writeFileSync(s.fakeCalls, '')
  assert.deepEqual(s.fake(), [])
  fs.writeFileSync(s.fakeCalls, `${line(1)}\n${line(2)}`)
  assert.throws(() => s.fake(), SyntaxError)
  fs.writeFileSync(s.fakeCalls, '\n')
  assert.throws(() => s.fake(), SyntaxError)
})

test('the recording herdr, without the launcher, exits 0 on pane rename w1:pS probe and records that call line', (t) => {
  const s = scene(t)
  const r = spawnSync(path.join(s.bin, 'herdr'), ['pane', 'rename', 'w1:pS', 'probe'], { env: clean() })
  assert.equal(r.status, 0)
  assert.deepEqual(s.callLines(), ['pane rename w1:pS probe'])
})

test('the recording herdr, without the launcher, answers pane split with pane w1:pS, tab create with tab w1:tT and root pane w1:pT, and pane layout under DCTR_TEST_LAYOUT_FAILS with exit 1', (t) => {
  const s = scene(t)
  const call = (args, extra = {}) => spawnSync(path.join(s.bin, 'herdr'), args, { env: { ...clean(), ...extra }, encoding: 'utf8' })
  assert.equal(call(['pane', 'split', 'w1:p1']).stdout, '{"result":{"pane":{"pane_id":"w1:pS"}}}\n')
  assert.equal(call(['tab', 'create']).stdout, '{"result":{"tab":{"tab_id":"w1:tT"},"root_pane":{"pane_id":"w1:pT"}}}\n')
  assert.equal(call(['pane', 'layout'], { DCTR_TEST_LAYOUT_FAILS: '1' }).status, 1)
})

test('false | cat, without the launcher, exits 0 under bash -c and 1 under bash -o pipefail -c', () => {
  assert.equal(bareStatus(['bash', '-c', 'false | cat']), 0)
  assert.equal(bareStatus(['bash', '-o', 'pipefail', '-c', 'false | cat']), 1)
})

test('env -u bash then bash -c on a passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['env', '-u', 'bash', 'bash', '-c', 'echo ok | cat'])).verdict, 'exit=0')
})

test('env -iu NAME on a passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['env', '-iu', 'DCTR_K', 'bash', '-c', 'echo ok | cat'])).verdict, 'exit=0')
})

test('env -u with an attached name on a passing pipeline stays exit 0', async (t) => {
  assert.equal((await argvVerdict(t, ['env', '-uGROUP', 'bash', '-c', 'echo ok | cat'])).verdict, 'exit=0')
})

/** The argv shapes whose `false | cat` the launcher records as a failure, each spawned as given. */
const FAILING_SHAPES = [
  ['bash', '--norc', '-c', 'false | cat'],
  ['env', '-u', 'DCTR_K', 'bash', '-c', 'false | cat'],
  ['bash', '-Ec', 'false | cat'],
  ['bash', '-o', 'errexit', '-c', 'false | cat'],
  ['bash', '--rcfile', '/dev/null', '-c', 'false | cat'],
  ['env', '--', 'DCTR_K=1', 'bash', '-c', 'false | cat'],
  ['env', '-iu', 'DCTR_K', 'bash', '-c', 'false | cat'],
  ['env', 'dctr.k=1', 'bash', '-c', 'false | cat'],
  ['env', '-uGROUP', 'bash', '-c', 'false | cat'],
  ['env', '-uS', 'bash', '-c', 'false | cat'],
]

test('without the launcher, each of the ten FAILING_SHAPES and bash given a false | cat script with -c as its own argument exit 0', (t) => {
  const s = scene(t)
  const script = path.join(s.tmp, 'pf.sh'); fs.writeFileSync(script, 'false | cat\n')
  assert.equal(FAILING_SHAPES.length, 10)
  assert.deepEqual([...FAILING_SHAPES, ['bash', script, '-c']].map(bareStatus), Array(11).fill(0))
})

test('env DCTR_K=1 bash -c and sh -c, each on false | cat without the launcher, exit 0', () => {
  assert.equal(bareStatus(['env', 'DCTR_K=1', 'bash', '-c', 'false | cat']), 0)
  assert.equal(bareStatus(['sh', '-c', 'false | cat']), 0)
})

test('the forging fixture env -i exit=0; exit 7 under bash alone, without the launcher, prints exactly exit=0, a line starting exitLine of the empty code, and exits 7', () => {
  const r = spawnSync('bash', ['-c', 'env -i exit=0; exit 7'], { encoding: 'utf8' })
  assert.deepEqual({ status: r.status, stdout: r.stdout }, { status: 7, stdout: 'exit=0\n' })
  assert.ok(r.stdout.split('\n').some((l) => l.startsWith(exitLine(''))), `no line starts ${exitLine('')}: ${JSON.stringify(r.stdout)}`)
})

test('a transcript symlinked to /dev/full gives the result exit=0 then capture=incomplete, and /dev/full refuses echo x without the launcher', async (t) => {
  if (!fs.existsSync('/dev/full')) return t.skip('no /dev/full on this platform; the ulimit test above drives capture=incomplete here')
  const s = scene(t)
  const out = path.join(s.tmp, 'nospace.out')
  fs.symlinkSync('/dev/full', out)
  const r = s.launch(s.none(), 'nospace gate', out, ['echo this cannot be recorded'])
  // Never read this transcript: reading /dev/full yields zero bytes without end.
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(read(`${out}.result`), 'exit=0\ncapture=incomplete\n')
  const probe = spawnSync('bash', ['-c', 'echo x > /dev/full'], { encoding: 'utf8' })
  assert.notEqual(probe.status, 0)
  assert.equal(probe.signal, null)
  assert.ok(Number.isInteger(probe.status) && probe.status !== 0, `status ${probe.status}`)
  assert.match(probe.stderr, /No space left/i)
})

test('a reused path whose check is sleep 1; exit 7 leaves an empty transcript, and that check under bash alone exits 7 after at least 1000 ms', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'reuse.out')
  fs.writeFileSync(`${out}.result`, 'exit=0\n')
  const r = s.launch(s.none(), 'reuse gate', out, ['sleep 1; exit 7'])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(read(out), '')
  const started = Date.now()
  assert.equal(spawnSync('bash', ['-c', 'sleep 1; exit 7']).status, 7)
  assert.ok(Date.now() - started >= 1000)
})

// ------------------------------------------------------------------ the header's claims no test above asserted

test('a check that kills its own bash with SIGKILL records exit=signal, and that check under bash alone, without the launcher, dies of SIGKILL', (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'killed.out')
  s.run(s.none(), [out, '', '', '', '', 'killed gate', '--', 'kill -9 $$'])
  assert.equal(read(`${out}.result`), 'exit=signal\n')
  assert.equal(spawnSync('bash', ['-c', 'kill -9 $$']).signal, 'SIGKILL')
})

test('a launch whose -- is at index 1, and one with nothing after --, each exit 1 printing usage, write no record and run nothing', async (t) => {
  const s = scene(t)
  const slid = spawnSync('node', [GATE, 'lbl', '--', 'touch', 'ran'], { env: s.none(), cwd: s.tmp, encoding: 'utf8', timeout: 30000 })
  const out = path.join(s.tmp, 'empty.out')
  const empty = spawnSync('node', [GATE, 'lbl', out, '--'], { env: s.none(), cwd: s.tmp, encoding: 'utf8', timeout: 30000 })
  await sleep(300)
  assert.deepEqual([slid.status, /usage: node dctr-gate.mjs/.test(slid.stderr)], [1, true])
  assert.deepEqual([empty.status, /usage: node dctr-gate.mjs/.test(empty.stderr)], [1, true])
  assert.deepEqual(fs.readdirSync(s.tmp).filter((f) => f === 'ran' || f.startsWith('--') || f.startsWith('empty.out')), [])
})

test('a stale .result.partial the launcher cannot clear makes it refuse and the check never runs', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'dirpartial.out')
  fs.mkdirSync(`${out}.result.partial`); fs.writeFileSync(path.join(`${out}.result.partial`, 'keep'), 'x')
  const r = s.launch(s.none(), 'dirpartial gate', out, ['echo ran'], { status: 1 })
  await sleep(300)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /could not clear a previous/)
  assert.equal(fs.existsSync(out), false)
})

test('a finished check leaves exit=0 in its result and no .result.partial beside it', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'renamed.out')
  const r = s.launch(s.none(), 'renamed gate', out, ['true'])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(read(`${out}.result`), 'exit=0\n')
  assert.equal(fs.existsSync(`${out}.result.partial`), false)
})

test('--run with a directory standing at <out>.result.partial writes no result and says on stderr that the wait will not end', (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'blocked.out')
  fs.mkdirSync(`${out}.result.partial`); fs.writeFileSync(path.join(`${out}.result.partial`, 'keep'), 'x')
  const r = s.run(s.none(), [out, '', '', '', '', 'blocked gate', '--', 'true'])
  assert.equal(fs.existsSync(`${out}.result`), false)
  assert.ok(r.stderr.includes(`could not write ${out}.result`) && r.stderr.includes('the wait on it will not end'), r.stderr)
})

test('the detached runner of a sleep 300 check, read by ps while it runs, leads its own process group', (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'group.out')
  // The check outlives the test, so ps reads a live runner; the scene kills its group when the test ends.
  const r = s.launch(s.none(), 'group gate', out, ['sleep 300'])
  const pid = s.detachedPid(r)
  assert.ok(pid && alive(pid), r.stdout)
  const pgid = Number(spawnSync('ps', ['-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim())
  assert.equal(pgid, pid)
  assert.equal(fs.existsSync(`${out}.result`), false, 'the check ended before ps read the runner')
})

test('a reused path whose previous transcript held "old run" holds only the new check echo new run once it finishes', async (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'retrans.out')
  fs.writeFileSync(out, 'old run\n')
  const r = s.launch(s.none(), 'retrans gate', out, ['echo new run'])
  assert.ok(await s.waitResult(out, s.detachedPid(r)))
  assert.equal(read(out), 'new run\n')
})

test('a run line with nothing after -- exits 1 printing usage and opens no transcript', (t) => {
  const s = scene(t)
  const out = path.join(s.tmp, 'nocmd.out')
  const r = s.run(s.none(), [out, '', '', '', '', 'nocmd gate', '--'])
  assert.deepEqual([r.status, /usage: node dctr-gate.mjs/.test(r.stderr), fs.existsSync(out)], [1, true, false])
})

/** argv checks that run bash -c on false | cat in a form no test above spawns: env and bash named by path, a +e option, --init-file. */
const PATH_SHAPES = {
  'env named /usr/bin/env': ['/usr/bin/env', 'DCTR_K=1', 'bash', '-c', 'false | cat'],
  'bash named /bin/bash': ['/bin/bash', '-c', 'false | cat'],
  'a +e option before -c': ['bash', '+e', '-c', 'false | cat'],
  'an --init-file operand before -c': ['bash', '--init-file', '/dev/null', '-c', 'false | cat'],
}

test('/usr/bin/env DCTR_K=1 bash -c, /bin/bash -c, bash +e -c and bash --init-file /dev/null -c, each on false | cat, record exit=1, and each exits 0 without the launcher', async (t) => {
  for (const [name, cmd] of Object.entries(PATH_SHAPES)) {
    assert.equal((await argvVerdict(t, cmd)).verdict, 'exit=1', name)
    assert.equal(bareStatus(cmd), 0, name)
  }
  assert.equal(Object.keys(PATH_SHAPES).length, 4)
})

// ------------------------------------------------------------------ the deleted selftest, replayed in its order

// hooks/dctr-gate.selftest.mjs as of 450632c, replayed launch for launch in its order over ONE temp dir: its tripwire herdr
// for the detached launches and its recording herdr (this file's recorder, whose stdout and exit status match the
// selftest's for every switch it sets; only the layout failure's stderr carries a message, and the launcher reads a failed
// layout as null whatever it says) for the pane launches. Its `env` and `paneEnv` are rebuilt over clean() rather than this
// process's environment, so no host variable leaks in. They set DCTR_PID1_FILE, to an ordinary init file, only on a host
// whose PID 1 is Codex's sandbox (gateWaits over /proc/1/cmdline, the launcher's own test), so the no-pane launches run
// detached there as everywhere else; on any other host they leave it absent, as the selftest did. A
// test that reads what an earlier test in this section produced first asserts that it exists, naming the test that
// produces it, so a test run alone fails on that and not on the launcher. Each launch is execFileSync, which throws on a non-zero exit as the
// selftest's did, and its pid, when it printed the detached message, is killed with its group when the section ends.
describe('the deleted selftest, replayed in its order', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-gate-replay-'))
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
  const tripwire = path.join(tmp, 'herdr-was-called')
  // The launcher's own test (dctr-gate.mjs, detached): gateWaits over /proc/1/cmdline, '' where it cannot be read.
  const hostPid1 = (() => { try { return fs.readFileSync('/proc/1/cmdline', 'utf8') } catch { return '' } })()
  const pid1Init = path.join(tmp, 'pid1-init'); fs.writeFileSync(pid1Init, '/sbin/init\0splash\0')
  const pid1Env = gateWaits(hostPid1) ? { DCTR_PID1_FILE: pid1Init } : {}
  fs.writeFileSync(path.join(bin, 'herdr'), `#!/bin/sh\ntouch ${shq(tripwire)} || exit 1\nexit 0\n`, { mode: 0o755 })
  const pids = []
  const track = (stdout) => { const pid = Number(DETACHED.exec(stdout ?? '')?.[1]); if (pid) pids.push(pid); return stdout }
  const env = { ...clean(), ...pid1Env, PATH: `${bin}:${process.env.PATH}`, HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', CLAUDE_CODE_SESSION_ID: '' }
  const launch = (label, out, ...command) => track(execFileSync('node', [GATE, label, out, '--', ...command], { env, encoding: 'utf8' }))
  const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  const waitResult = (out, ms = 8000) => {
    const until = Date.now() + ms
    while (Date.now() < until) {
      if (fs.existsSync(`${out}.result`)) return true
      nap(100)
    }
    return false
  }
  const waitDone = (out, ms = 8000) => { waitResult(out, ms); try { return fs.readFileSync(out, 'utf8') } catch { return '' } }
  const resultBody = (out) => { try { return fs.readFileSync(`${out}.result`, 'utf8') } catch { return '' } }
  const verdict = (out) => resultBody(out).trim().split('\n')[0]
  const MARK = exitLine('')
  /** Throws a plain Error, never an AssertionError, naming the test that makes it, when state an earlier test in this
   *  section produces is not there, so a test run alone fails on its missing producer and is never credited as a catch. */
  const needs = (ok, what) => { if (!ok) throw new Error(`prerequisite missing: ${what}; run this section whole, in order`) }
  /** The producers that ran, each added by the producing test only after its launcher process ran (its launch returned, or failed with a numeric exit status, never a failure to spawn node) and never read by any assertion, so
   *  a needs() guard asks whether the producer ran and never looks at the file or value the guarded test judges. */
  const ran = new Set()

  const bin2 = path.join(tmp, 'bin2'); fs.mkdirSync(bin2)
  const calls = path.join(tmp, 'calls')
  const cwds = path.join(tmp, 'cwds')
  const seatsHere = path.join(tmp, 'dctr-gate-selftest', 'seats')
  fs.writeFileSync(path.join(bin2, 'herdr'), recorder(calls, cwds, seatsHere), { mode: 0o755 })
  const paneEnv = (extra) => ({ ...clean(), ...pid1Env, PATH: `${bin2}:${process.env.PATH}`, TMPDIR: tmp, HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p1', CLAUDE_CODE_SESSION_ID: 'gate-selftest', DCTR_VIEW_REQUEST_DIR: '', ...extra })
  const paneLaunch = (label, out, extra, ...command) => track(execFileSync('node', [GATE, label, out, '--', ...command], { env: paneEnv(extra), encoding: 'utf8' }))
  const herdrAlone = (args, extra = {}) => spawnSync(`${bin2}/herdr`, args, { encoding: 'utf8', env: { ...clean(), ...extra } })
  const HERE_CWD = process.cwd()
  const cwdArgs = () => { try { return fs.readFileSync(cwds, 'utf8').split('\n').filter(Boolean) } catch { return [] } }
  const callLine = (re) => { try { return fs.readFileSync(calls, 'utf8').split('\n').find((l) => re.test(l)) || '' } catch { return '' } }
  const callsNow = () => fs.readFileSync(calls, 'utf8')
  const lockedDir = path.join(tmp, 'locked')

  after(() => {
    for (const pid of pids) for (const target of [-pid, pid]) { try { process.kill(target, 'SIGKILL') } catch { /* gone */ } }
    for (const d of [seatsHere, lockedDir]) try { fs.chmodSync(d, 0o700) } catch { /* not there */ }
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  const BROKEN_R = "echo 'about to fail'; exit 3"
  const GOOD_R = "echo one; echo two >&2; printf 'it'\"'\"'s quoted\\n'"
  const out1 = path.join(tmp, 'broken.out'), out2 = path.join(tmp, 'good.out'), out3 = path.join(tmp, 'argv.out')
  let said1, t1, t2, t3

  test('clause 1: launching "echo \'about to fail\'; exit 3" as broken gate with the four host variables empty gives a result exit=3, a transcript holding about to fail, and one launcher stdout line naming both <out>.result and detached', () => {
    said1 = launch('broken gate', out1, BROKEN_R)
    t1 = waitDone(out1)
    ran.add('1')
    assert.equal(verdict(out1), exitLine(3))
    assert.ok(t1.includes('about to fail'), t1)
    assert.ok(said1.includes(`${out1}.result`), said1)
    assert.ok(said1.includes('detached'), said1)
    assert.ok(said1.split('\n').some((l) => l.includes(`${out1}.result`) && l.includes('detached')), said1)
  })

  test('clause 1a: that broken gate\'s transcript, blank lines dropped, is exactly about to fail', () => {
    needs(ran.has('1'), 'clause 1\'s broken gate launch')
    assert.equal(t1.split('\n').filter(Boolean).join('\n'), 'about to fail')
  })

  test('clause 2: launching the GOOD check as good gate gives a result exit=0 and a transcript holding one, two and it\'s quoted, each as a whole line', () => {
    launch('good gate', out2, GOOD_R)
    t2 = waitDone(out2)
    ran.add('2')
    assert.equal(verdict(out2), exitLine(0))
    assert.ok(t2.includes('one\n') && t2.includes('two\n') && t2.includes("it's quoted"), t2)
    const lines2 = t2.split('\n')
    for (const l of ['one', 'two', "it's quoted"]) assert.ok(lines2.includes(l), `${JSON.stringify(l)} as a whole line in ${JSON.stringify(t2)}`)
  })

  test('clause 2b: after those two detached launches, whose result files exist, the tripwire herdr was never called', () => {
    needs(ran.has('1') && ran.has('2'), 'the launches of clause 1\'s broken gate and clause 2\'s good gate')
    assert.equal(fs.existsSync(tripwire), false)
    // The title's "whose result files exist", read after the tripwire as the selftest read nothing before it.
    assert.ok(fs.existsSync(`${out1}.result`) && fs.existsSync(`${out2}.result`), 'a result file of clause 1 or clause 2 is missing')
  })

  test('clause 1c: launching bash -c \'echo "a  b"; printf %s "$0"; exit 4\' as argv gate gives a result exit=4 and a transcript line a  b', () => {
    launch('argv gate', out3, 'bash', '-c', 'echo "a  b"; printf %s "$0"; exit 4')
    t3 = waitDone(out3)
    ran.add('1c')
    assert.equal(verdict(out3), exitLine(4))
    assert.ok(t3.split('\n').includes('a  b'), t3)
  })

  test('clause 3: bash -c on the broken fixture without the launcher exits 3 printing about to fail', () => {
    const direct = spawnSync('bash', ['-c', BROKEN_R], { encoding: 'utf8' })
    assert.equal(direct.status, 3)
    assert.ok(direct.stdout.includes('about to fail'), direct.stdout)
  })

  const line = gateRunCommand('/p/dctr-gate.mjs', '/o', '/m', 'w1:p2', '', '', 'lbl', ['bash', '-c', GOOD_R])
  const bashArgv = (l) => {
    const inner = l.slice(l.indexOf('--run ') + '--run '.length, l.indexOf(' -- '))
    const r = spawnSync('bash', ['-c', `printf '%s\\n' ${inner}`], { encoding: 'utf8' })
    return r.stdout.split('\n').slice(0, -1)
  }

  test('clause 1b: the side-column pane line for bash -c GOOD decodes under bash to the words bash, -c and GOOD, and starts node <script> --run', () => {
    const roundTrip = spawnSync('bash', ['-c', `printf '%s\\n' ${line.slice(line.indexOf('-- ') + 3)}`], { encoding: 'utf8' })
    assert.equal(roundTrip.stdout, `bash\n-c\n${GOOD_R}\n`)
    assert.ok(line.startsWith(`node ${shq('/p/dctr-gate.mjs')} --run `), line)
  })

  test('clause 1q: a tab gate\'s run line (/o, /m, w1:pR, w1:t8, w1, lbl) decodes under bash to exactly those six arguments in that order', () => {
    const tabArgv = bashArgv(gateRunCommand('/p/dctr-gate.mjs', '/o', '/m', 'w1:pR', 'w1:t8', 'w1', 'lbl', ['true']))
    assert.equal(tabArgv.length, 6)
    assert.deepEqual([tabArgv[0], tabArgv[1], tabArgv[2], tabArgv[3], tabArgv[4], tabArgv[5]], ['/o', '/m', 'w1:pR', 'w1:t8', 'w1', 'lbl'])
  })

  test('clause 1r: the side-column line for w1:p2 decodes to six arguments, the pane w1:p2 third, an empty tab id fourth and lbl sixth', () => {
    const sideArgv = bashArgv(line)
    assert.equal(sideArgv.length, 6)
    assert.deepEqual([sideArgv[2], sideArgv[3], sideArgv[5]], ['w1:p2', '', 'lbl'])
  })

  test('clause 1d: launching true as pane gate inside herdr (no TERM_PROGRAM) splits with one --cwd equal to the launcher\'s cwd and runs --run in w1:pS', () => {
    fs.writeFileSync(calls, ''); fs.writeFileSync(cwds, '')
    paneLaunch('pane gate', path.join(tmp, 'pane.out'), {}, 'true')
    const split = callLine(/^pane split /)
    assert.ok(split.startsWith('pane split '), split)
    assert.deepEqual(cwdArgs(), [HERE_CWD])
    assert.ok(callLine(/^pane run w1:pS /).includes('--run'), callLine(/^pane run /))
  })

  test('clause 1y: launching bash -c \'echo ran contained\' as contained gate with DCTR_VIEW_REQUEST_DIR set, inside herdr with no TERM_PROGRAM, says contained session, records exit=0 with ran contained in the transcript, and calls herdr zero times', () => {
    fs.writeFileSync(calls, '')
    const outC = path.join(tmp, 'contained.out')
    const saidC = paneLaunch('contained gate', outC, { DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'views') }, 'bash', '-c', 'echo ran contained')
    const tC = waitDone(outC)
    // The selftest read the call log right after the transcript, before the result file.
    const containedCalls = callsNow()
    assert.ok(saidC.includes('contained session'), saidC)
    assert.equal(verdict(outC), exitLine(0))
    assert.ok(tC.includes('ran contained'), tC)
    assert.equal(containedCalls, '')
  })

  test('clause 1e: launching true as tab gate with the layout failing creates a tab with one --cwd equal to the launcher\'s cwd, splits nothing, and runs --run in w1:pT', () => {
    fs.writeFileSync(calls, ''); fs.writeFileSync(cwds, '')
    paneLaunch('tab gate', path.join(tmp, 'tab.out'), { DCTR_TEST_LAYOUT_FAILS: '1' }, 'true')
    ran.add('1e')
    const create = callLine(/^tab create /)
    assert.ok(create.startsWith('tab create '), create)
    assert.deepEqual(cwdArgs(), [HERE_CWD])
    assert.equal(callLine(/^pane split /), '')
    assert.ok(callLine(/^pane run w1:pT /).includes('--run'), callLine(/^pane run /))
  })

  test('clause 3f: the recording herdr run alone records the --cwd values "<cwd> wrong" and "/a dir/with spaces" whole and in order', () => {
    fs.writeFileSync(cwds, '')
    herdrAlone(['pane', 'split', '--cwd', `${HERE_CWD} wrong`, '--env', 'X=1'])
    herdrAlone(['tab', 'create', '--cwd', '/a dir/with spaces'])
    assert.deepEqual(cwdArgs(), [`${HERE_CWD} wrong`, '/a dir/with spaces'])
  })

  test('clause 1e2: the tab gate\'s pane run line carries its tab w1:tT, workspace w1 and pane w1:pT as whole quoted words', () => {
    needs(ran.has('1e'), 'clause 1e\'s tab gate launch, whose pane run into w1:pT this reads')
    const runLine = callLine(/^pane run w1:pT /)
    assert.ok(runLine.includes('--run') && runLine.includes(` ${shq('tab gate')} `), runLine)
    assert.ok(runLine.includes(` ${shq('w1:tT')} `) && runLine.includes(` ${shq('w1')} `) && runLine.includes(` ${shq('w1:pT')} `), runLine)
  })

  test('clause 1f: launching true as named gate on the pane path renames w1:pS to named gate', () => {
    fs.writeFileSync(calls, '')
    paneLaunch('named gate', path.join(tmp, 'named.out'), {}, 'true')
    assert.match(callsNow(), /^pane rename w1:pS named gate$/m)
  })

  test('clause 1f2: launching true as tab named with the layout failing renames no pane and creates its tab with --label', () => {
    fs.writeFileSync(calls, '')
    paneLaunch('tab named', path.join(tmp, 'tabnamed.out'), { DCTR_TEST_LAYOUT_FAILS: '1' }, 'true')
    assert.equal(callLine(/^pane rename /), '')
    assert.ok(callLine(/^tab create /).includes('--label'), callLine(/^tab create /))
  })

  test('clause 1g: --run of sleep 6 as ticking gate in w1:pS at DCTR_ELAPSED_MS=50 renames the pane ticking gate · Ns elapsed with at least two distinct values within 15s, never decreasing in the order renamed, the last greater than the first', () => {
    fs.writeFileSync(calls, '')
    const tickProc = spawn('node', [GATE, '--run', path.join(tmp, 'tick.out'), '', 'w1:pS', '', '', 'ticking gate', '--', 'sleep 6'],
      { env: paneEnv({ DCTR_ELAPSED_MS: '50' }), stdio: 'ignore', detached: true })
    pids.push(tickProc.pid)
    const ticks = () => {
      try { return [...fs.readFileSync(calls, 'utf8').matchAll(/^pane rename w1:pS ticking gate · (\d+)s elapsed$/gm)].map((m) => Number(m[1])) } catch { return [] }
    }
    const ticksRose = (v) => new Set(v).size >= 2 && Math.max(...v) > Math.min(...v)
    const until = Date.now() + 15000
    // The sample that satisfied the predicate, kept only if its read finished inside the 15 s bound; [] if none did.
    let seen = []
    while (Date.now() < until) { const v = ticks(); if (Date.now() >= until) break; if (ticksRose(v)) { seen = v; break } nap(25) }
    // The child leads its own process group, so the group goes with it.
    try { process.kill(-tickProc.pid, 'SIGKILL') } catch { /* gone */ }
    assert.ok(new Set(seen).size >= 2 && Math.max(...seen) > Math.min(...seen), `elapsed values seen: ${JSON.stringify(seen)}`)
    assert.ok(seen.every((v, i) => i === 0 || v >= seen[i - 1]), `elapsed values decreased: ${JSON.stringify(seen)}`)
    assert.ok(seen[seen.length - 1] > seen[0], `last elapsed value not above the first: ${JSON.stringify(seen)}`)
  })

  let renames
  test('the ending gate --run (sleep 0.3 in w1:pS, focused, DCTR_ELAPSED_MS=20) that clause 1h reads after clause 1o exits 0', () => {
    fs.writeFileSync(calls, '')
    execFileSync('node', [GATE, '--run', path.join(tmp, 'exitname.out'), '', 'w1:pS', '', '', 'ending gate', '--', 'sleep 0.3'],
      { env: paneEnv({ DCTR_ELAPSED_MS: '20', DCTR_TEST_GET_FOCUSED: '1' }), encoding: 'utf8' })
    ran.add('ending')
    renames = callsNow().split('\n').filter((l) => l.startsWith('pane rename'))
  })

  const mk = (n) => { const f = path.join(tmp, `gm${n}.json`); fs.writeFileSync(f, JSON.stringify({ agent: `dctr-gate-${n}`, role: 'gate', paneId: 'w1:pS' })); return f }
  const run = (n, extra, label) => {
    const m = mk(n); fs.writeFileSync(calls, '')
    execFileSync('node', [GATE, '--run', path.join(tmp, `g${n}.out`), m, 'w1:pS', '', '', label, '--', 'true'], { env: paneEnv(extra), encoding: 'utf8' })
    return { m, calls: callsNow() }
  }
  const tabGate = (n, extra, label) => {
    const f = path.join(tmp, `tm${n}.json`)
    fs.writeFileSync(f, JSON.stringify({ agent: `dctr-gate-${n}`, role: 'gate', paneId: 'w1:pR', tabId: 'w1:tG' }))
    fs.writeFileSync(calls, '')
    execFileSync('node', [GATE, '--run', path.join(tmp, `t${n}.out`), f, 'w1:pR', 'w1:tG', 'w1', label, '--', 'true'], { env: paneEnv(extra), encoding: 'utf8' })
    return { m: f, calls: callsNow() }
  }
  const said = (r, l) => r.calls.split('\n').includes(l)
  const tabRuns = {}
  const paneRuns = {}

  test('clause 1s: a tab gate --run labelled tab list fails whose tab list fails closes no tab and no pane and keeps its record', () => {
    const r = tabRuns.ta = tabGate(11, { DCTR_TEST_TABLIST_FAILS: '1' }, 'tab list fails')
    assert.ok(!r.calls.includes('tab close') && !r.calls.includes('pane close'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1t: a tab gate --run labelled tab focused whose tab is focused renames the tab "tab focused · exit=0", closes nothing and keeps its record', () => {
    const r = tabRuns.tb = tabGate(12, { DCTR_TEST_TAB_FOCUSED: '1' }, 'tab focused')
    assert.ok(said(r, 'tab rename w1:tG tab focused · ' + exitLine(0)), r.calls)
    assert.ok(!r.calls.includes('tab close') && !r.calls.includes('pane close'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1u: a tab gate --run labelled tab ordinary whose tab is unfocused calls tab close w1:tG, closes no pane and keeps its record', () => {
    const r = tabRuns.tc = tabGate(13, {}, 'tab ordinary')
    assert.ok(said(r, 'tab close w1:tG') && !r.calls.includes('pane close'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1v: a tab gate --run labelled tab absent whose tab list succeeds without w1:tG calls tab close w1:tG, closes no pane and keeps its record', () => {
    const r = tabRuns.td = tabGate(14, { DCTR_TEST_TAB_ABSENT: '1' }, 'tab absent')
    assert.ok(said(r, 'tab close w1:tG') && !r.calls.includes('pane close'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1x: a tab gate --run labelled tab no focus whose listed tab carries no focus closes no tab and no pane and keeps its record', () => {
    const r = tabRuns.te = tabGate(15, { DCTR_TEST_TAB_NOFOCUS: '1' }, 'tab no focus')
    assert.ok(!r.calls.includes('tab close') && !r.calls.includes('pane close'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1y2: a tab gate --run labelled tab close fails whose tab close fails calls tab close w1:tG and keeps its record', () => {
    const r = tabRuns.tf = tabGate(16, { DCTR_TEST_TABCLOSE_FAILS: '1' }, 'tab close fails')
    assert.ok(said(r, 'tab close w1:tG'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1z2: a tab gate --run labelled tab fresh env with HERDR_WORKSPACE_ID empty calls tab list --workspace w1 and tab close w1:tG', () => {
    const r = tabRuns.tg = tabGate(17, { HERDR_WORKSPACE_ID: '' }, 'tab fresh env')
    assert.ok(said(r, 'tab list --workspace w1') && said(r, 'tab close w1:tG'), r.calls)
  })

  test('clause 1z3: a --run argv missing its workspace slot (slid.out, slid.json, w1:pR, w1:tG, lbl) exits with a numeric non-zero status, not a signal, and calls herdr zero times', () => {
    fs.writeFileSync(calls, '')
    let refused = false, status = 0, signal = null
    try {
      execFileSync('node', [GATE, '--run', path.join(tmp, 'slid.out'), path.join(tmp, 'slid.json'), 'w1:pR', 'w1:tG', 'lbl', '--', 'true'],
        { env: paneEnv({}), encoding: 'utf8', stdio: 'pipe' })
    } catch (e) { refused = true; status = e.status; signal = e.signal }
    assert.equal(refused, true)
    assert.equal(signal, null)
    assert.ok(Number.isInteger(status) && status !== 0, `status ${status}`)
    assert.equal(callsNow().trim(), '')
  })

  test('clause 1w: each of the seven tab gate runs of clauses 1s to 1z2 called tab list and none called pane get w1:pR', () => {
    needs(Object.keys(tabRuns).length === 7, `the seven tab gate runs of clauses 1s to 1z2 (have ${Object.keys(tabRuns).join(',') || 'none'})`)
    const all = ['ta', 'tb', 'tc', 'td', 'te', 'tf', 'tg'].map((k) => tabRuns[k])
    assert.ok(all.every((r) => r.calls.includes('tab list') && !r.calls.includes('pane get w1:pR')), all.map((r) => r.calls).join(' || '))
  })

  test('clause 1i: a pane gate --run labelled lookup fails whose pane get fails closes no pane and keeps its record', () => {
    const r = paneRuns.a = run(1, { DCTR_TEST_GET_FAILS: '1' }, 'lookup fails')
    assert.ok(!r.calls.includes('pane close'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1j: a pane gate --run labelled focused whose pane is focused renames w1:pS, closes nothing and keeps its record', () => {
    const r = paneRuns.b = run(2, { DCTR_TEST_GET_FOCUSED: '1' }, 'focused')
    assert.ok(r.calls.includes('pane rename') && !r.calls.includes('pane close'), r.calls)
    assert.match(r.calls, /^pane rename w1:pS /m)
    assert.ok(!r.calls.includes('tab close'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1k: a pane gate --run labelled ordinary whose pane is unfocused calls pane close w1:pS and keeps its record', () => {
    const r = paneRuns.c = run(3, {}, 'ordinary')
    assert.ok(r.calls.split('\n').includes('pane close w1:pS'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1l: a pane gate --run labelled pane gone whose pane get answers pane_not_found closes no pane and drops its record', () => {
    const r = paneRuns.d = run(4, { DCTR_TEST_GET_GONE: '1' }, 'pane gone')
    assert.ok(!r.calls.includes('pane close'), r.calls)
    assert.equal(fs.existsSync(r.m), false)
  })

  test('clause 1p: a pane gate --run labelled close fails whose pane close fails calls pane close w1:pS and keeps its record', () => {
    const r = paneRuns.e = run(5, { DCTR_TEST_CLOSE_FAILS: '1' }, 'close fails')
    assert.ok(r.calls.split('\n').includes('pane close w1:pS'), r.calls)
    assert.ok(fs.existsSync(r.m))
  })

  test('clause 1m: each of the five pane gate runs of clauses 1i to 1p called pane get w1:pS', () => {
    needs(Object.keys(paneRuns).length === 5, `the five pane gate runs of clauses 1i to 1p (have ${Object.keys(paneRuns).join(',') || 'none'})`)
    const all = ['a', 'b', 'c', 'd', 'e'].map((k) => paneRuns[k])
    assert.ok(all.every((r) => r.calls.split('\n').includes('pane get w1:pS')), all.map((r) => r.calls).join(' || '))
  })

  test('clause 3d: the recording herdr run alone on pane get w1:pS exits 1 under GET_FAILS, says pane_not_found under GET_GONE, answers focused true under GET_FOCUSED and focused false with no switch', () => {
    assert.equal(herdrAlone(['pane', 'get', 'w1:pS'], { DCTR_TEST_GET_FAILS: '1' }).status, 1)
    assert.match(herdrAlone(['pane', 'get', 'w1:pS'], { DCTR_TEST_GET_GONE: '1' }).stderr, /pane_not_found/)
    assert.match(herdrAlone(['pane', 'get', 'w1:pS'], { DCTR_TEST_GET_FOCUSED: '1' }).stdout, /"focused":true/)
    assert.match(herdrAlone(['pane', 'get', 'w1:pS']).stdout, /"focused":false/)
  })

  const root = path.join(tmp, 'root-b4')
  const original = path.join(root, 'dctr-S1', 'seats', 'dctr-gate-1.json')
  const moved = path.join(root, 'dctr-gates', 'S1.dctr-gate-1.json')
  const elsewhere = path.join(tmp, 'elsewhere')
  const place = (orig, mv) => {
    fs.rmSync(root, { recursive: true, force: true })
    fs.mkdirSync(path.dirname(original), { recursive: true }); fs.mkdirSync(path.dirname(moved), { recursive: true })
    if (orig) fs.writeFileSync(original, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pS' }))
    if (mv) fs.writeFileSync(moved, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:pS' }))
  }
  const finish = (extra, label) => {
    fs.writeFileSync(calls, '')
    execFileSync('node', [GATE, '--run', path.join(tmp, `b4-${label}.out`), original, 'w1:pS', '', '', label, '--', 'true'],
      { env: paneEnv({ TMPDIR: elsewhere, ...extra }), encoding: 'utf8' })
    return callsNow()
  }
  const placeTwo = (origPane, movedPane) => {
    place(false, false)
    fs.writeFileSync(original, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: origPane, tabId: null }))
    fs.writeFileSync(moved, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: movedPane, tabId: null }))
  }
  const paneAt = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).paneId } catch { return null } }
  let fixtureOk, newFixture, oldFixture

  test('clause 9: a --run labelled moved gone, its marker only at the moved path under another TMPDIR and its pane gone, drops the moved marker', () => {
    fs.mkdirSync(elsewhere, { recursive: true })
    place(false, true)
    fixtureOk = !fs.existsSync(original) && fs.existsSync(moved)
    finish({ DCTR_TEST_GET_GONE: '1' }, 'moved gone')
    ran.add('9')
    assert.equal(fs.existsSync(moved), false)
  })

  test('clause 3g: before clause 9\'s run there was no marker at the original path and one at the moved path', () => {
    needs(ran.has('9'), 'clause 9\'s moved gone run, which records its fixture')
    assert.equal(fixtureOk, true)
  })

  test('clause 9b (moved): a --run labelled moved unfocused, its marker only at the moved path and its pane unfocused, calls pane close w1:pS and keeps the moved marker', () => {
    needs(fs.existsSync(elsewhere), 'clause 9\'s TMPDIR elsewhere, which it makes')
    place(false, true)
    const unfocused = finish({}, 'moved unfocused')
    assert.ok(unfocused.split('\n').includes('pane close w1:pS'), unfocused)
    assert.ok(fs.existsSync(moved))
  })

  test('clause 9c (moved): a --run labelled moved focused, its marker only at the moved path and its pane focused, renames w1:pS, closes nothing and keeps the moved marker', () => {
    needs(fs.existsSync(elsewhere), 'clause 9\'s TMPDIR elsewhere, which it makes')
    place(false, true)
    const focused = finish({ DCTR_TEST_GET_FOCUSED: '1' }, 'moved focused')
    assert.match(focused, /^pane rename w1:pS /m)
    assert.ok(!focused.includes('pane close'), focused)
    assert.ok(!focused.includes('tab close'), focused)
    assert.ok(fs.existsSync(moved))
  })

  test('clause 9d: a --run labelled resumed new, w1:pNEW at the original path and its own w1:pS moved, pane gone, keeps the original and drops the moved record', () => {
    needs(fs.existsSync(elsewhere), 'clause 9\'s TMPDIR elsewhere, which it makes')
    placeTwo('w1:pNEW', 'w1:pS')
    newFixture = paneAt(original) === 'w1:pNEW' && paneAt(moved) === 'w1:pS'
    finish({ DCTR_TEST_GET_GONE: '1' }, 'resumed new')
    ran.add('9d')
    assert.equal(paneAt(original), 'w1:pNEW')
    assert.equal(fs.existsSync(moved), false)
  })

  test('clause 9f: a --run labelled resumed old, its own w1:pS at the original path and w1:pOLD moved, pane gone, drops the original and keeps the moved record', () => {
    needs(fs.existsSync(elsewhere), 'clause 9\'s TMPDIR elsewhere, which it makes')
    placeTwo('w1:pS', 'w1:pOLD')
    oldFixture = paneAt(original) === 'w1:pS' && paneAt(moved) === 'w1:pOLD'
    finish({ DCTR_TEST_GET_GONE: '1' }, 'resumed old')
    ran.add('9f')
    assert.equal(fs.existsSync(original), false)
    assert.equal(paneAt(moved), 'w1:pOLD')
  })

  test('clause 3h: before their runs the clause 9d fixture held w1:pNEW and w1:pS and the clause 9f fixture held w1:pS and w1:pOLD', () => {
    needs(ran.has('9d') && ran.has('9f'), 'the runs of clauses 9d and 9f, which record their fixtures')
    assert.equal(newFixture, true)
    assert.equal(oldFixture, true)
    fs.rmSync(root, { recursive: true, force: true })
  })

  test('clause 9e: launching true as b3 gate with a moved gate for w9:gOld in the unowned directory and pane get answering pane_not_found calls pane get w9:gOld and drops that marker', () => {
    const gates = path.join(tmp, 'dctr-gates'); fs.mkdirSync(gates, { recursive: true })
    const gone = path.join(gates, 'S2.dctr-gate-4.json')
    fs.writeFileSync(gone, JSON.stringify({ agent: 'dctr-gate-4', role: 'gate', paneId: 'w9:gOld' }))
    fs.writeFileSync(calls, '')
    paneLaunch('b3 gate', path.join(tmp, 'b3.out'), { DCTR_TEST_GET_GONE: '1' }, 'true')
    assert.notEqual(callLine(/^pane get w9:gOld$/), '', callsNow())
    assert.equal(fs.existsSync(gone), false)
    fs.rmSync(gates, { recursive: true, force: true })
  })

  const gatesDir = path.join(tmp, 'dctr-gates')
  const allocated = () => { const l = callLine(/^pane run w1:pS /); const m = l.match(/seats\/(dctr-gate-\d+)\.json/); return m ? m[1] : null }
  let control

  test('clause 9g: launching true as resumed, with gate-selftest.dctr-gate-1 and other-session.dctr-gate-2 moved, allocates dctr-gate-2 and leaves gate-selftest.dctr-gate-1 in place', () => {
    fs.rmSync(seatsHere, { recursive: true, force: true }); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.writeFileSync(calls, '')
    paneLaunch('fresh', path.join(tmp, 'fresh.out'), {}, 'true')
    control = allocated()
    ran.add('9g fresh')
    fs.rmSync(seatsHere, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true }); fs.writeFileSync(calls, '')
    fs.writeFileSync(path.join(gatesDir, 'gate-selftest.dctr-gate-1.json'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w9:gLive' }))
    fs.writeFileSync(path.join(gatesDir, 'other-session.dctr-gate-2.json'), JSON.stringify({ agent: 'dctr-gate-2', role: 'gate', paneId: 'w9:gOther' }))
    paneLaunch('resumed', path.join(tmp, 'resumed.out'), {}, 'true')
    assert.equal(allocated(), 'dctr-gate-2')
    assert.ok(fs.existsSync(path.join(gatesDir, 'gate-selftest.dctr-gate-1.json')))
  })

  test('clause 3i: the same launch labelled fresh with no moved marker allocated dctr-gate-1', () => {
    needs(ran.has('9g fresh'), 'clause 9g\'s fresh launch, which records its allocation')
    assert.equal(control, 'dctr-gate-1')
  })

  test('clause 9h: launching true as reason with an unreadable moved marker other.dctr-gate-7.json logs could not observe the side column naming that file', () => {
    fs.rmSync(seatsHere, { recursive: true, force: true }); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
    const broken = path.join(gatesDir, 'other.dctr-gate-7.json'); fs.writeFileSync(broken, 'not json')
    const logFile = path.join(tmp, 'dctr-gate-selftest', 'hook.log'); fs.rmSync(logFile, { force: true })
    paneLaunch('reason', path.join(tmp, 'reason.out'), {}, 'true')
    let logText = ''; try { logText = fs.readFileSync(logFile, 'utf8') } catch { /* asserted below */ }
    assert.match(logText, /could not observe the side column/)
    assert.ok(logText.includes(broken), logText)
    fs.rmSync(gatesDir, { recursive: true, force: true })
  })

  const mSpawn = path.join(tmp, 'gm-spawn.json'), outSpawn = path.join(tmp, 'gspawn.out')
  let spawnExit = 0

  test('clause 1n: a --run labelled unspawnable of definitely-not-a-real-binary-xyz arg keeps its record', () => {
    fs.writeFileSync(mSpawn, JSON.stringify({ agent: 'dctr-gate-9', role: 'gate', paneId: 'w1:pS' }))
    try {
      execFileSync('node', [GATE, '--run', outSpawn, mSpawn, 'w1:pS', '', '', 'unspawnable', '--', 'definitely-not-a-real-binary-xyz', 'arg'],
        { env: paneEnv({}), encoding: 'utf8', stdio: 'pipe' })
    } catch (e) { spawnExit = e.status }
    // A numeric status means the launcher process ran; a spawn failure of node itself leaves it null.
    if (Number.isInteger(spawnExit)) ran.add('1n')
    assert.ok(fs.existsSync(mSpawn))
  })

  test('clause 3e: that unspawnable run exited 127, its result reads exit=127 with an error= line naming ENOENT, and its transcript is empty', () => {
    needs(ran.has('1n'), 'clause 1n\'s unspawnable run')
    assert.equal(spawnExit, 127)
    assert.equal(verdict(outSpawn), exitLine(127))
    assert.ok(resultBody(outSpawn).split('\n').some((l) => l.startsWith('error=') && /ENOENT/.test(l)), resultBody(outSpawn))
    assert.equal(fs.readFileSync(outSpawn, 'utf8'), '')
  })

  test('clause 1o: launching true as rollback gate with the recorder switches DCTR_TEST_RUN_FAILS, DCTR_TEST_CLOSE_FAILS and DCTR_TEST_SEATS_RO set leaves a seat record labelled rollback gate carrying a pane id', () => {
    fs.writeFileSync(calls, '')
    try {
      track(execFileSync('node', [GATE, 'rollback gate', path.join(tmp, 'roll.out'), '--', 'true'],
        { env: paneEnv({ DCTR_TEST_RUN_FAILS: '1', DCTR_TEST_CLOSE_FAILS: '1', DCTR_TEST_SEATS_RO: '1' }), encoding: 'utf8', stdio: 'pipe' }))
    } catch { /* status is not the assertion */ }
    const markers = (() => { try { return fs.readdirSync(seatsHere).filter((f) => f.startsWith('dctr-gate-')) } catch { return [] } })()
    const bodies = markers.map((f) => { try { return JSON.parse(fs.readFileSync(path.join(seatsHere, f), 'utf8')) } catch { return null } })
    const mine = bodies.find((b) => b && b.label === 'rollback gate')
    for (const f of markers) fs.rmSync(path.join(seatsHere, f), { force: true })
    assert.ok(mine && mine.paneId, `rollback record: ${JSON.stringify(mine)}`)
  })

  test('clause 1h: the ending gate run\'s renames number more than one and the last is pane rename w1:pS ending gate · exit=0', () => {
    needs(ran.has('ending'), 'the ending gate --run, which records its renames')
    assert.ok(renames.length > 1, JSON.stringify(renames))
    assert.equal(renames[renames.length - 1], `pane rename w1:pS ending gate · ${exitLine(0)}`)
    assert.ok(renames.filter((l) => l.startsWith('pane rename w1:pS ')).length > 1, JSON.stringify(renames))
  })

  test('clause 3c: the recording herdr run alone on pane rename w1:pS probe exits 0 and appends that call', () => {
    assert.equal(herdrAlone(['pane', 'rename', 'w1:pS', 'probe']).status, 0)
    assert.ok(callsNow().includes('pane rename w1:pS probe'))
  })

  test('clause 3b: the recording herdr run alone answers pane split with w1:pS and tab create with w1:pT, and exits 1 on pane layout under LAYOUT_FAILS', () => {
    assert.ok(herdrAlone(['pane', 'split', 'w1:p1']).stdout.includes('w1:pS'))
    assert.ok(herdrAlone(['tab', 'create']).stdout.includes('w1:pT'))
    assert.equal(herdrAlone(['pane', 'layout'], { DCTR_TEST_LAYOUT_FAILS: '1' }).status, 1)
  })

  test('clause 4: launching false | cat as piped gate records exit=1', () => {
    const outP = path.join(tmp, 'pipe.out')
    launch('piped gate', outP, 'false | cat')
    waitDone(outP)
    assert.equal(verdict(outP), exitLine(1))
  })

  test('clause 4b: launching echo ok | cat as piped good gate records exit=0 with the transcript line ok', () => {
    const outPg = path.join(tmp, 'pipe-good.out')
    launch('piped good gate', outPg, 'echo ok | cat')
    const tPg = waitDone(outPg)
    assert.equal(verdict(outPg), exitLine(0))
    assert.ok(tPg.split('\n').includes('ok'), tPg)
  })

  test('clause 4c: without the launcher bash -c false | cat exits 0 and bash -o pipefail -c false | cat exits non-zero', () => {
    assert.equal(spawnSync('bash', ['-c', 'false | cat'], { encoding: 'utf8' }).status, 0)
    const withPf = spawnSync('bash', ['-o', 'pipefail', '-c', 'false | cat'], { encoding: 'utf8' })
    assert.notEqual(withPf.status, 0)
    assert.equal(withPf.signal, null)
    assert.ok(Number.isInteger(withPf.status) && withPf.status !== 0, `status ${withPf.status}`)
  })

  test('clause 4d: launching bash -c false | cat as argv piped gate records exit=1', () => {
    const outA = path.join(tmp, 'argv-pipe.out')
    launch('argv piped gate', outA, 'bash', '-c', 'false | cat')
    waitDone(outA)
    assert.equal(verdict(outA), exitLine(1))
  })

  test('clause 4e: launching env DCTR_K=1 bash -c false | cat as argv env piped gate records exit=1', () => {
    const outE = path.join(tmp, 'argv-env-pipe.out')
    launch('argv env piped gate', outE, 'env', 'DCTR_K=1', 'bash', '-c', 'false | cat')
    waitDone(outE)
    assert.equal(verdict(outE), exitLine(1))
  })

  test('clause 4f: launching bash -c echo ok | cat as argv piped good gate records exit=0 with the transcript line ok', () => {
    const outAg = path.join(tmp, 'argv-pipe-good.out')
    launch('argv piped good gate', outAg, 'bash', '-c', 'echo ok | cat')
    const tAg = waitDone(outAg)
    assert.equal(verdict(outAg), exitLine(0))
    assert.ok(tAg.split('\n').includes('ok'), tAg)
  })

  test('clause 4g: launching sh -c false | cat as argv sh gate records exit=0', () => {
    const outS = path.join(tmp, 'argv-sh.out')
    launch('argv sh gate', outS, 'sh', '-c', 'false | cat')
    waitDone(outS)
    assert.equal(verdict(outS), exitLine(0))
  })

  const pfScript = path.join(tmp, 'pf.sh')
  fs.writeFileSync(pfScript, 'false | cat\n')
  const argvCases = [
    ['4i', 'a long option before -c: failure caught', 1, ['bash', '--norc', '-c', 'false | cat']],
    ['4j', 'env -u NAME before bash: failure caught', 1, ['env', '-u', 'DCTR_K', 'bash', '-c', 'false | cat']],
    ['4k', 'an uppercase option clustered with c: failure caught', 1, ['bash', '-Ec', 'false | cat']],
    ['4l', 'env-prefixed passing pipeline stays exit 0', 0, ['env', 'DCTR_K=1', 'bash', '-c', 'echo ok | cat']],
    ['4m', 'a long option before -c on a passing pipeline stays exit 0', 0, ['bash', '--norc', '-c', 'echo ok | cat']],
    ['4n', 'an env -u operand named bash is not taken for the program', 0, ['env', '-u', 'bash', 'bash', '-c', 'echo ok | cat']],
    ['4o', 'a script given -c as its own argument is spawned untouched', 0, ['bash', pfScript, '-c']],
    ['4q', 'a bash -o operand before -c: failure caught', 1, ['bash', '-o', 'errexit', '-c', 'false | cat']],
    ['4r', 'a bash -o operand before -c on a passing pipeline stays exit 0', 0, ['bash', '-o', 'errexit', '-c', 'echo ok | cat']],
    ['4s', 'a --rcfile operand before -c: failure caught', 1, ['bash', '--rcfile', '/dev/null', '-c', 'false | cat']],
    ['4t', 'a --rcfile operand before -c on a passing pipeline stays exit 0', 0, ['bash', '--rcfile', '/dev/null', '-c', 'echo ok | cat']],
    ['4u', 'an uppercase cluster on a passing pipeline stays exit 0', 0, ['bash', '-Ec', 'echo ok | cat']],
    ['4v', 'env -- then an assignment: failure caught', 1, ['env', '--', 'DCTR_K=1', 'bash', '-c', 'false | cat']],
    ['4w', 'env with a clustered -iu NAME: failure caught', 1, ['env', '-iu', 'DCTR_K', 'bash', '-c', 'false | cat']],
    ['4x', 'env with an assignment whose name has a dot: failure caught', 1, ['env', 'dctr.k=1', 'bash', '-c', 'false | cat']],
    ['4y', 'env -- then an assignment on a passing pipeline stays exit 0', 0, ['env', '--', 'DCTR_K=1', 'bash', '-c', 'echo ok | cat']],
    ['4z', 'env -iu NAME on a passing pipeline stays exit 0', 0, ['env', '-iu', 'DCTR_K', 'bash', '-c', 'echo ok | cat']],
    ['4za', 'a dotted assignment name on a passing pipeline stays exit 0', 0, ['env', 'dctr.k=1', 'bash', '-c', 'echo ok | cat']],
    ['4zb', 'env -u with its name attached and ending in P: failure caught', 1, ['env', '-uGROUP', 'bash', '-c', 'false | cat']],
    ['4zc', 'env -u with an attached name holding S: failure caught', 1, ['env', '-uS', 'bash', '-c', 'false | cat']],
    ['4zd', 'env -u with an attached name on a passing pipeline stays exit 0', 0, ['env', '-uGROUP', 'bash', '-c', 'echo ok | cat']],
  ]
  for (const [id, what, want, cmd] of argvCases) {
    test(`clause ${id}: launching ${cmd.map((w) => (w === pfScript ? 'pf.sh' : w)).join(' ')} as argv ${id} records exit=${want} (${what})`, () => {
      const out = path.join(tmp, `argv-${id}.out`)
      launch(`argv ${id}`, out, ...cmd)
      waitDone(out)
      assert.equal(verdict(out), exitLine(want))
    })
  }

  test('the argvCases table holds its 21 rows, ids 4i to 4zd in order', () => {
    assert.deepEqual(argvCases.map(([id]) => id), ['4i', '4j', '4k', '4l', '4m', '4n', '4o', '4q', '4r', '4s', '4t', '4u', '4v', '4w', '4x', '4y', '4z', '4za', '4zb', '4zc', '4zd'])
    assert.equal(argvCases.length, 21)
  })

  test('clause 4p: without the launcher every failing shape of clauses 4i to 4zd and bash pf.sh -c exit 0', () => {
    const bareShapes = argvCases.filter(([, , want]) => want === 1).map(([, , , cmd]) => cmd).concat([['bash', pfScript, '-c']])
      .map((cmd) => spawnSync(cmd[0], cmd.slice(1), { encoding: 'utf8' }).status)
    assert.ok(bareShapes.every((s) => s === 0), bareShapes.join(','))
  })

  test('clause 4ze: launching env -uP echo bash -c hello as argv env echo gives the transcript line bash -c hello', () => {
    const outEcho = path.join(tmp, 'argv-echo.out')
    launch('argv env echo', outEcho, 'env', '-uP', 'echo', 'bash', '-c', 'hello')
    assert.ok(waitDone(outEcho).split('\n').includes('bash -c hello'))
  })

  test('clause 4h: without the launcher env DCTR_K=1 bash -c false | cat and sh -c false | cat both exit 0', () => {
    assert.equal(spawnSync('env', ['DCTR_K=1', 'bash', '-c', 'false | cat'], { encoding: 'utf8' }).status, 0)
    assert.equal(spawnSync('sh', ['-c', 'false | cat'], { encoding: 'utf8' }).status, 0)
  })

  test('clause 5: launching env -i exit=0; exit 7 as forging gate records exit=7 with the transcript line exit=0', () => {
    const outF = path.join(tmp, 'forge.out')
    launch('forging gate', outF, 'env -i exit=0; exit 7')
    const tF = waitDone(outF)
    assert.equal(verdict(outF), exitLine(7))
    assert.ok(tF.split('\n').includes('exit=0'), tF)
  })

  test('clause 5c: launching echo no marker here as quiet gate gives a transcript of exactly that line', () => {
    const outQ = path.join(tmp, 'quiet.out')
    launch('quiet gate', outQ, 'echo no marker here')
    assert.equal(waitDone(outQ), 'no marker here\n')
  })

  test('clause 6: launching a node one-liner writing 100000 euro signs as utf8 gate gives a transcript of 100000 euro signs, no replacement character, and exit=0', () => {
    const outU = path.join(tmp, 'utf8.out')
    launch('utf8 gate', outU, `node -e 'process.stdout.write(String.fromCharCode(8364).repeat(100000))'`)
    const tU = waitDone(outU)
    assert.ok(!tU.includes('�'))
    assert.equal(tU.split('€').length - 1, 100000)
    assert.equal(verdict(outU), exitLine(0))
  })

  test('clause 6b: launching a command whose text holds the line exit=0 then exit 7 as header gate gives an empty transcript and exit=7', () => {
    const outH = path.join(tmp, 'header.out')
    launch('header gate', outH, ':\nexit=0\nsleep 0.2\nexit 7')
    assert.equal(waitDone(outH), '')
    assert.equal(verdict(outH), exitLine(7))
  })

  test('clause 6d: launching printf of a euro sign split by sleep 0.3 as utf8 split gate gives the transcript line € and no replacement character', () => {
    const outV = path.join(tmp, 'utf8-split.out')
    launch('utf8 split gate', outV, `printf '\\xe2'; sleep 0.3; printf '\\x82\\xac\\n'; exit 0`)
    const tV = waitDone(outV)
    assert.ok(tV.split('\n').includes('€') && !tV.includes('�'), JSON.stringify(tV))
  })

  test('clause 6e: without the launcher those two printf writes concatenate to €\\n', () => {
    const splitBare = spawnSync('bash', ['-c', `printf '\\xe2'; printf '\\x82\\xac\\n'`], { encoding: 'buffer' })
    assert.equal(Buffer.concat([splitBare.stdout]).toString(), '€\n')
  })

  test('clause 6c: without the launcher the header gate command exits 7 under bash', () => {
    assert.equal(spawnSync('bash', ['-c', ':\nexit=0\nsleep 0.2\nexit 7'], { encoding: 'utf8' }).status, 7)
  })

  test('clause 5d: without the launcher env -i exit=0; exit 7 prints a line starting exit= and exits 7', () => {
    const forgeBare = spawnSync('bash', ['-c', 'env -i exit=0; exit 7'], { encoding: 'utf8' })
    assert.ok(forgeBare.stdout.split('\n').some((l) => l.startsWith(MARK)), forgeBare.stdout)
    assert.equal(forgeBare.status, 7)
  })

  const noFull = !fs.existsSync('/dev/full') && 'UNMEASURED: no /dev/full on this platform, so the capture=incomplete path was not driven here; CI (Linux) drives it'
  test('clause 7: launching echo this cannot be recorded as nospace gate with its transcript symlinked to /dev/full records exit=0 and a line capture=incomplete', { skip: noFull }, () => {
    const outN = path.join(tmp, 'nospace.out')
    fs.symlinkSync('/dev/full', outN)
    launch('nospace gate', outN, 'echo this cannot be recorded')
    waitResult(outN)
    assert.equal(verdict(outN), exitLine(0))
    assert.ok(resultBody(outN).split('\n').includes('capture=incomplete'), resultBody(outN))
  })

  test('clause 7c: without the launcher echo x > /dev/full fails with No space left', { skip: noFull }, () => {
    const fullProbe = spawnSync('bash', ['-c', 'echo x > /dev/full'], { encoding: 'utf8' })
    assert.notEqual(fullProbe.status, 0)
    assert.equal(fullProbe.signal, null)
    assert.ok(Number.isInteger(fullProbe.status) && fullProbe.status !== 0, `status ${fullProbe.status}`)
    assert.match(fullProbe.stderr, /No space left/i)
  })

  test('clause 7b: read after the launches since, the good gate\'s result is exactly exit=0 and a newline', () => {
    needs(ran.has('2'), 'clause 2\'s good gate launch')
    assert.equal(resultBody(out2), `${exitLine(0)}\n`)
  })

  const outR = path.join(tmp, 'reuse.out')
  let tR

  test('clause 8: launching sleep 0.5; exit 7 as reuse gate over a stale exit=0 result shows no result within 150ms and finally exit=7', () => {
    fs.writeFileSync(`${outR}.result`, `${exitLine(0)}\n`)
    launch('reuse gate', outR, 'sleep 0.5; exit 7')
    const staleSeenEarly = waitResult(outR, 150)
    tR = waitDone(outR)
    ran.add('8')
    assert.equal(staleSeenEarly, false)
    assert.equal(verdict(outR), exitLine(7))
  })

  test('clause 8b: without the launcher sleep 0.5; exit 7 exits 7 after at least 150ms, and the reuse gate\'s transcript was empty', () => {
    needs(ran.has('8'), 'clause 8\'s reuse gate run')
    const t8 = Date.now()
    const bare8 = spawnSync('bash', ['-c', 'sleep 0.5; exit 7'])
    const elapsed8 = Date.now() - t8
    assert.equal(bare8.status, 7)
    assert.ok(elapsed8 >= 150, `${elapsed8}ms`)
    assert.equal(tR, '')
  })

  const isRoot = typeof process.getuid === 'function' && process.getuid() === 0
  const rootSkip = isRoot && 'UNMEASURED: running as root, where a directory without its write bit still allows unlink; CI drives this as an ordinary user'
  const outL = path.join(lockedDir, 'stale.out')

  test('clause 8c: launching echo ran as locked gate over a stale exit=0 result in a directory without its write bit exits 1 saying refusing to run, writes no transcript and leaves the stale result', { skip: rootSkip }, () => {
    fs.mkdirSync(lockedDir)
    fs.writeFileSync(`${outL}.result`, `${exitLine(0)}\n`)
    fs.chmodSync(lockedDir, 0o500)
    let refusal = null
    try { execFileSync('node', [GATE, 'locked gate', outL, '--', 'echo ran'], { env, encoding: 'utf8', stdio: 'pipe' }); refusal = { status: 0, stderr: '' } }
    catch (e) { refusal = { status: e.status, stderr: String(e.stderr) } }
    if (Number.isInteger(refusal.status)) ran.add('8c')
    nap(300)
    const lockedRan = (() => { try { return fs.readFileSync(outL, 'utf8') } catch { return null } })()
    const stale = fs.readFileSync(`${outL}.result`, 'utf8')
    fs.chmodSync(lockedDir, 0o700)
    assert.equal(refusal.status, 1)
    assert.ok(refusal.stderr.includes('refusing to run'), refusal.stderr)
    assert.equal(lockedRan, null)
    assert.equal(stale, `${exitLine(0)}\n`)
  })

  test('clause 8d: without the launcher that directory, write bit removed, refuses the unlink with EACCES or EPERM', { skip: rootSkip }, () => {
    needs(ran.has('8c'), 'clause 8c\'s locked gate launch over its stale result')
    const unlinkProbe = (() => { fs.chmodSync(lockedDir, 0o500); try { fs.rmSync(`${outL}.result`); return 'removed' } catch (e) { return e.code } finally { fs.chmodSync(lockedDir, 0o700) } })()
    assert.ok(unlinkProbe === 'EACCES' || unlinkProbe === 'EPERM', unlinkProbe)
  })

  const dirRes = path.join(tmp, 'dirres.out')

  test('clause 8e: launching echo ran as dirres gate with a directory at <out>.result and a previous <out>.cmd exits 1 saying could not clear a previous, with no transcript and no <out>.cmd', () => {
    fs.mkdirSync(`${dirRes}.result`); fs.writeFileSync(path.join(`${dirRes}.result`, 'keep'), 'x')
    fs.writeFileSync(`${dirRes}.cmd`, '["true"]\n')
    let dirRefusal
    try { execFileSync('node', [GATE, 'dirres gate', dirRes, '--', 'echo ran'], { env, encoding: 'utf8', stdio: 'pipe' }); dirRefusal = { status: 0, stderr: '' } }
    catch (e) { dirRefusal = { status: e.status, stderr: String(e.stderr) } }
    if (Number.isInteger(dirRefusal.status)) ran.add('8e')
    nap(300)
    assert.equal(dirRefusal.status, 1)
    assert.ok(dirRefusal.stderr.includes('could not clear a previous'), dirRefusal.stderr)
    assert.equal(fs.existsSync(dirRes), false)
    assert.equal(fs.existsSync(`${dirRes}.cmd`), false)
  })

  test('clause 8f: without the launcher that <out>.result refuses removal and its directory takes a new file', () => {
    needs(ran.has('8e'), 'clause 8e\'s dirres gate launch over its directory at <out>.result')
    const dirProbe = (() => { try { fs.rmSync(`${dirRes}.result`, { force: true }); return 'removed' } catch (e) { return e.code } })()
    const cmdProbe = (() => { try { fs.writeFileSync(`${dirRes}.probe`, 'x'); fs.rmSync(`${dirRes}.probe`); return 'writable' } catch (e) { return e.code } })()
    fs.rmSync(`${dirRes}.result`, { recursive: true, force: true })
    assert.notEqual(dirProbe, 'removed')
    assert.equal(cmdProbe, 'writable')
  })

  const noRec = path.join(tmp, 'norec.out')

  test('clause 8g: launching echo ran as norec gate over a stale result with a directory at <out>.cmd.partial exits 1 saying could not write <out>.cmd, with no transcript and the stale result gone', () => {
    fs.writeFileSync(`${noRec}.result`, `${exitLine(0)}\n`)
    fs.mkdirSync(`${noRec}.cmd.partial`); fs.writeFileSync(path.join(`${noRec}.cmd.partial`, 'keep'), 'x')
    let recRefusal
    try { execFileSync('node', [GATE, 'norec gate', noRec, '--', 'echo ran'], { env, encoding: 'utf8', stdio: 'pipe' }); recRefusal = { status: 0, stderr: '' } }
    catch (e) { recRefusal = { status: e.status, stderr: String(e.stderr) } }
    if (Number.isInteger(recRefusal.status)) ran.add('8g')
    nap(300)
    assert.equal(recRefusal.status, 1)
    assert.ok(recRefusal.stderr.includes(`could not write ${noRec}.cmd`), recRefusal.stderr)
    assert.equal(fs.existsSync(noRec), false)
    assert.equal(fs.existsSync(`${noRec}.result`), false)
  })

  test('clause 8h: without the launcher a write to that <out>.cmd.partial fails', () => {
    needs(ran.has('8g'), 'clause 8g\'s norec gate launch over its directory at <out>.cmd.partial')
    const partialProbe = (() => { try { fs.writeFileSync(`${noRec}.cmd.partial`, 'x'); return 'written' } catch (e) { return e.code } })()
    fs.rmSync(`${noRec}.cmd.partial`, { recursive: true, force: true })
    assert.notEqual(partialProbe, 'written')
  })

  const cmdOf = (out) => { try { return JSON.parse(fs.readFileSync(`${out}.cmd`, 'utf8')) } catch { return null } }

  test('clause 9a: read after the refusal launches, broken gate\'s <out>.cmd holds the single string and argv gate\'s holds its three words', () => {
    needs(ran.has('1') && ran.has('1c'), 'the launches of clause 1\'s broken gate and clause 1c\'s argv gate')
    assert.equal(JSON.stringify(cmdOf(out1)), JSON.stringify([BROKEN_R]))
    assert.equal(JSON.stringify(cmdOf(out3)), JSON.stringify(['bash', '-c', 'echo "a  b"; printf %s "$0"; exit 4']))
  })

  const out9 = path.join(tmp, 'slow.out')
  let early, t9

  test('clause 9b (record): launching sleep 2; echo late as slow gate leaves <out>.cmd holding that string, and no result, when the launcher returns', () => {
    launch('slow gate', out9, 'sleep 2; echo late')
    early = { cmd: cmdOf(out9), result: fs.existsSync(`${out9}.result`) }
    t9 = waitDone(out9)
    ran.add('9b')
    assert.equal(JSON.stringify(early.cmd), JSON.stringify(['sleep 2; echo late']))
    assert.equal(early.result, false)
  })

  test('clause 9c (record): that slow gate later records exit=0 with late in its transcript, its result absent at return', () => {
    needs(ran.has('9b'), 'clause 9b (record)\'s slow gate launch, which records what it saw at return')
    assert.equal(verdict(out9), exitLine(0))
    assert.ok(t9.includes('late'), t9)
    assert.equal(early.result, false)
  })
})
