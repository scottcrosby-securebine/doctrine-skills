// node:test suite driving hooks/dctr-seat.mjs, the seat marker hook, as a process, beside the other launches its four
// old selftests made: hooks/dctr-token.mjs, hooks/dctr-gate.mjs and hooks/dctr-pane.mjs spawned from a Codex shell,
// suiteOutcome over real child processes, and hooks/hooks.json read from this checkout. It ports, in each old file's
// order, every clause of hooks/dctr-seat.selftest.mjs and hooks/dctr-seat.codex.selftest.mjs that spawns a process or
// reads a real file, and every clause of hooks/dctr-seat.contained.selftest.mjs and hooks/dctr-seat.teardown.selftest.mjs;
// the in-process clauses are in hooks/dctr-seat.test.mjs, except these, which run in process and read no file but are
// here beside the runs whose fixtures or environment they check: clauses 3y and 3x (the dctr-token runs' fixtures),
// codex clauses 3a, 3b, 3c and 3d (this describe's payloads and rollout lines; 3a and 3d are also in the fast file over
// its own payloads), codex clauses 1a, 1b, 2c and 1h, run once this describe has written its rollouts, 2c and 1h on
// payloads whose cwd is its temp directory (all four also in the fast file), and codex clause 1ac0
// (the red-team launch's environment). Each old file is one describe, which keeps that file's own
// temp directory, its own fake or tripwire herdr first on PATH, and its order: a test reads what the tests before it in
// its describe produced, so a describe is run whole. Every hook, launcher and token run is given clean(), this
// process's environment with every name beginning HERDR_, HC_, DCTR_ or CODEX_ removed, and TERM_PROGRAM,
// CLAUDE_CODE_SESSION_ID, CLAUDE_CONFIG_DIR and NODE_TEST_CONTEXT, plus the variables its old selftest set. The contained describe runs each command hooks/hooks.json registers as written, from this
// process's working directory, with CLAUDE_PLUGIN_ROOT set to plugin, a directory in its temp directory whose hooks/
// links to this file's folder, so the hook it runs is the one beside this file. The exceptions: the probes that run a fixture on its own to show what it does without the hook
// (the suiteOutcome children, the teardown fake herdr run by bash, and the contained tripwires run once each by contained clause 3f), which
// inherit this process's environment as their selftest's did. Teardown td11 and td83 skip when a probe directory at mode 0500
// takes a write, since then the refused write they rely on cannot be staged, and td72 skips where ownPidNs() is an
// @unknown identity, which is private to each process, so the hook cannot read this process's planted lock as its own.
// Each describe runs each recorder it generates (herdr, and in the contained describe hc and herdr-app) by bare name
// with its children's PATH before any of its tests runs, and fails unless the recorder answers within 10 s (proveRecorder). Each describe that runs to its end removes its
// temp directory; node builds every describe's body, so a run filtered to some describes leaves the temp directories the
// unselected ones made. The
// detached children the hook and the gate launcher start run checks that end within seconds (true, sleep 2) or a sweep
// that exits. A title that names "clause <id>" ports that clause of dctr-seat.selftest.mjs; "codex clause <id>",
// "contained clause <id>" and "teardown td<n>" port the clauses of the other three, td<n> numbering the teardown file's
// checks in order (the clause map in the lane's record gives each one's old line). Titles name the inputs their test
// runs and the outcome it asserts for them, nothing beyond those inputs.
delete process.env.HC_TERMINAL_ID
import { test, describe, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync, execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { SESSION_END_WAIT_MS, sleepMs, liveWork, sideOccupants, ownPidNs, PIDLESS_STALE_FACTOR, PLACEMENT_STALE_MS } from './dctr-state.mjs'
import { suiteOutcome } from './dctr-pool.mjs'
import { gateWaits, codexShell, hostOf, seatTranscriptPath, clearSweepSkip } from './dctr-codexhost.mjs'
import { restoreSkip } from './dctr-kickoff.mjs'
import { placeSkipReason, sweepAction, seatPlacement, TOKEN_TTL_MS, shq } from './dctr-naming.mjs'

const HERE = import.meta.dirname
const HOOK = path.join(HERE, 'dctr-seat.mjs')
const GATE = path.join(HERE, 'dctr-gate.mjs')

/** A module-scope list, failing when the list is emptied. */
const list = (a) => { assert.ok(a.length > 0, 'the fixture list is empty'); return a }

// Every temp directory below is made under os.tmpdir() and resolved to an absolute path, so a relative TMPDIR names the
// same directory for a child as for this process. A path written into a generated shell script is single-quoted
// with shq, so any byte but NUL is literal there, but a bin directory goes first on PATH, where a colon would split it.
// The check reads the resolved path, since a relative TMPDIR puts the cwd into every bin's PATH entry.
const TMP_ROOT = path.resolve(os.tmpdir())
assert.ok(!TMP_ROOT.includes(':'), `os.tmpdir() resolved, ${JSON.stringify(TMP_ROOT)}, holds a colon, which would split this file's PATH entries`)

/** This process's environment without the names beginning HERDR_, HC_, DCTR_ or CODEX_ and the four named below, so no run inherits the herdr it runs in. */
const clean = () => {
  const env = { ...process.env }
  for (const k of Object.keys(env)) {
    if (/^(HERDR_|HC_|DCTR_|CODEX_)/.test(k) || ['TERM_PROGRAM', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CONFIG_DIR', 'NODE_TEST_CONTEXT'].includes(k)) delete env[k]
  }
  return env
}

// The hook timed from the moment its payload is handed over. It reads stdin only once its modules have loaded, so waiting
// until it starts that read (a preload writes one byte to fd 3 as the hook calls readFileSync(0)) leaves node's start-up
// out of what is timed. Shared by the codex and teardown describes, as each selftest carried the same line.
const STDIN_READY = `--import=data:text/javascript,${encodeURIComponent("import fs from 'node:fs'; const r = fs.readFileSync; fs.readFileSync = function (f, ...a) { if (f === 0) fs.writeSync(3, 'r'); return r.call(this, f, ...a) }")}`
const waitFor = (pred, ms = 8000) => { const until = Date.now() + ms; while (Date.now() < until) { if (pred()) return true; sleepMs(50) } return false }
// Where a temp directory cannot execute (a noexec TMPDIR), a lookup of herdr, hc or herdr-app by name would pass over the
// generated recorder to an installed one, so each describe runs this proof as soon as it writes its recorders. It runs
// in the describe's body, so a failure fails that describe and none of its tests runs.
/** Fixture proof: `name` run by bare name under `env` is the recorder that logs to `log`: within 10 s it exits 0 and
 *  logs --version. A program that never answers is killed at 10 s and fails the proof. */
const proveRecorder = (name, env, log) => {
  fs.rmSync(log, { force: true })
  const r = spawnSync(name, ['--version'], { env, encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL' })
  let logged = ''; try { logged = fs.readFileSync(log, 'utf8') } catch { /* nothing logged */ }
  fs.rmSync(log, { force: true })
  assert.equal(r.status, 0, `${name} on PATH ${env.PATH} did not answer as the recorder: ${r.error?.code ?? `exit ${r.status}`}`)
  assert.ok(logged.includes('--version'), `${name} on PATH ${env.PATH} exited 0 without logging to ${log}, so it is not the recorder`)
}

// ================================================================ hooks/dctr-seat.selftest.mjs: its process and file clauses, in order

describe('dctr-seat.selftest.mjs, the clauses that read hooks.json or spawn a process', () => {
  // ---- hooks.json's SessionEnd timeout
  const hooksJson = JSON.parse(fs.readFileSync(new URL('./hooks.json', import.meta.url), 'utf8'))
  const sessionEnd = (hooksJson.hooks?.SessionEnd || []).flatMap((m) => m.hooks || [])
  const timeoutMs = Math.min(...sessionEnd.map((h) => (h.timeout ?? 60) * 1000))

  test("clause 1ay: SESSION_END_WAIT_MS is under the smaller of 1500 ms and hooks.json's SessionEnd timeout, which is finite", () => {
    assert.ok(Number.isFinite(timeoutMs), String(timeoutMs))
    assert.ok(SESSION_END_WAIT_MS < Math.min(1500, timeoutMs), `wait ${SESSION_END_WAIT_MS}ms vs budget 1500ms and hooks.json timeout ${timeoutMs}ms`)
  })

  test('clause 3t: hooks.json declares at least one SessionEnd hook, with a finite positive timeout', () => {
    assert.ok(sessionEnd.length > 0)
    assert.ok(Number.isFinite(timeoutMs))
    assert.ok(timeoutMs > 0)
  })

  // ---- suiteOutcome over real child processes
  const execFileAsync = promisify(execFile)
  const runLike = async (file, args) => {
    try { const { stdout } = await execFileAsync(file, args, { encoding: 'utf8' }); return { code: 0, out: String(stdout || '') } } catch (e) {
      return { code: e.code, signal: e.signal, out: String(e.stdout || '') + String(e.stderr || '') }
    }
  }
  const R = {}

  test('clause 1bg: suiteOutcome is error for a node child that kills itself with SIGKILL and for a spawn of a path that does not exist', async () => {
    R.passed = await runLike('node', ['-e', 'console.log("PASS  a")'])
    R.failed = await runLike('node', ['-e', 'console.log("PASS  a");console.log("FAIL  b");process.exit(1)'])
    R.died = await runLike('node', ['-e', 'process.exit(1)'])
    R.killed = await runLike('node', ['-e', 'process.kill(process.pid, "SIGKILL")'])
    const noSuch = path.join(os.tmpdir(), 'dctr-no-such-binary-8f2a')
    R.absent = !fs.existsSync(noSuch)
    assert.ok(R.absent, `${noSuch} exists, so it is not spawned`)
    R.unspawnable = await runLike(noSuch, [])
    assert.equal(suiteOutcome(R.killed), 'error')
    assert.equal(suiteOutcome(R.unspawnable), 'error')
  })

  test('clause 2bg: suiteOutcome is clean for a node child printing PASS and exiting 0, noticed for one printing FAIL and exiting 1, silent for one exiting 1 with no output', () => {
    assert.equal(suiteOutcome(R.passed), 'clean')
    assert.equal(suiteOutcome(R.failed), 'noticed')
    assert.equal(suiteOutcome(R.died), 'silent')
  })

  test('clause 3bg: without suiteOutcome, the passing child exited 0 with no FAIL, the failing one 1 with a FAIL, the dying one 1 with no FAIL, the killed one by SIGKILL with no numeric code, and the unspawnable one a string code and no signal', () => {
    assert.equal(R.passed.code, 0)
    assert.ok(!/FAIL /.test(R.passed.out))
    assert.equal(R.failed.code, 1)
    assert.ok(/FAIL /.test(R.failed.out))
    assert.equal(R.died.code, 1)
    assert.ok(!/FAIL /.test(R.died.out))
    assert.equal(R.killed.signal, 'SIGKILL')
    assert.notEqual(typeof R.killed.code, 'number')
    assert.equal(R.absent, true)
    assert.equal(typeof R.unspawnable.code, 'string')
    assert.ok(!R.unspawnable.signal)
  })

  // ---- dctr-token.mjs with a recording herdr first on PATH
  const SESSION_PANE = 'w4Z:p1'
  const TTL = String(TOKEN_TTL_MS)
  // The argv columns of clause 1bc's table in hooks/dctr-seat.test.mjs: [the dctr-token argv, the argv herdr must get].
  const TOKEN_OPTION_CASES = [
    [['3', '1', '4'],
      ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--ttl-ms', TTL]],
    [['3', '1', '4', '--epic', 'E7'],
      ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--token', 'epic=E7', '--ttl-ms', TTL]],
    [['3', '1', '4', '--phase', 'code-token'],
      ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--token', 'phase=code-token', '--ttl-ms', TTL]],
    [['3', '1', '4', '--owed'],
      ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4·owed', '--ttl-ms', TTL]],
    [['3', '1', '4', '--owed', '--phase', 'code-token', '--epic', 'Abbbbbbbbbbbbbbbbbbbbbbb'],
      ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4·owed',
        '--token', 'epic=Abbbbbbbbbbbbbbbbbbbbbbb', '--token', 'phase=code-token', '--ttl-ms', TTL]],
  ]
  const LEAKED = { HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_TAB_ID: 'w2Z:t1', HERDR_WORKSPACE_ID: 'w2Z', HERDR_SOCKET_PATH: '/u/.config/herdr/herdr.sock' }
  const CORE_LEAKED = { TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't17', ...LEAKED }

  const TOKEN_SCRIPT = path.join(HERE, 'dctr-token.mjs')
  const tokenTmp = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-token-')))
  after(() => fs.rmSync(tokenTmp, { recursive: true, force: true }))
  const tokenBin = path.join(tokenTmp, 'bin'); fs.mkdirSync(tokenBin)
  const herdrLog = path.join(tokenTmp, 'herdr-calls')
  fs.writeFileSync(path.join(tokenBin, 'herdr'),
    `#!/bin/sh\nprintf '%s\\n' "$@" >> ${shq(herdrLog)}\nprintf '%s\\n' '--END--' >> ${shq(herdrLog)}\nexit "\${DCTR_FAKE_HERDR_EXIT:-0}"\n`)
  fs.chmodSync(path.join(tokenBin, 'herdr'), 0o755)
  proveRecorder('herdr', { ...clean(), PATH: `${tokenBin}:${process.env.PATH}` }, herdrLog)
  const IN_HERDR = { HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w4W', HERDR_PANE_ID: SESSION_PANE }
  const runToken = (args, env = {}) => {
    fs.rmSync(herdrLog, { force: true })
    const r = spawnSync('node', [TOKEN_SCRIPT, ...args], {
      encoding: 'utf8',
      env: { ...clean(), PATH: `${tokenBin}:${process.env.PATH}`, HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', HC_TERMINAL_ID: '', TERM_PROGRAM: '', DCTR_VIEW_REQUEST_DIR: '', DCTR_FAKE_HERDR_EXIT: '', ...env },
    })
    const calls = fs.existsSync(herdrLog)
      ? fs.readFileSync(herdrLog, 'utf8').split('--END--\n').filter(Boolean).map((c) => c.slice(0, -1).split('\n'))
      : []
    return { code: r.status, out: `${r.stdout}${r.stderr}`, calls }
  }
  const ID_PATTERN_IN_TEST = /^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/
  const BAD_VALUES = ['bad id', '-E7', 'x'.repeat(25), 'ph.ase', '', 'E7\n']
  const TOKEN_BAD_ARGS = [
    ...BAD_VALUES.flatMap((v) => [['3', '1', '4', '--epic', v], ['3', '1', '4', '--phase', v]]),
    ['3', '1', '4', '--epic'],
    ['3', '1', '4', '--phase'],
    ['3', '1', '4', '--epic', 'E7', '--epic', 'E8'],
    ['3', '1', '4', '--phase', 'a', '--phase', 'a'],
    ['3', '1', '4', '--owed', '--owed'],
    ['3', '1', '4', '--bogus'],
    ['3', '1', '4', '--epic=E7'],
    ['3', '1', '4', '--owed', 'yes'],
    ['3', '1', '4', 'constructor', 'E7'],
    ['3', '1', 'x'],
    ['3', '1'],
    ['--epic', 'E7', '3', '1', '4'],
  ]
  const CONTAINED = { ...IN_HERDR, DCTR_VIEW_REQUEST_DIR: tokenTmp }

  test('clause 1bd: inside herdr, each of the 24 malformed dctr-token calls (six bad values each for --epic and for --phase, then 12 structural cases) exits 1 with a usage line and makes no herdr call', () => {
    for (const a of list(TOKEN_BAD_ARGS)) {
      const r = runToken(a, IN_HERDR)
      assert.equal(r.code, 1, JSON.stringify(a))
      assert.ok(/usage:/.test(r.out), `${JSON.stringify(a)}: ${r.out}`)
      assert.equal(r.calls.length, 0, JSON.stringify(a))
    }
  })

  test('clause 2 (T-token): inside herdr, each of the five well-formed dctr-token calls exits 0 and makes exactly one herdr call with its row\'s argv', () => {
    for (const [args, want] of list(TOKEN_OPTION_CASES)) {
      const r = runToken(args, IN_HERDR)
      assert.equal(r.code, 0, args.join(' '))
      assert.equal(r.calls.length, 1, args.join(' '))
      assert.deepStrictEqual(r.calls[0], want)
    }
  })

  test('clause 1be: outside herdr dctr-token 3 1 4 --epic E7 --phase code-token --owed exits 0 standing down with no herdr call; inside herdr with herdr exiting 1, 3 1 4 --owed exits 0 noting herdr refused, after one call', () => {
    const outside = runToken(['3', '1', '4', '--epic', 'E7', '--phase', 'code-token', '--owed'])
    const refused = runToken(['3', '1', '4', '--owed'], { ...IN_HERDR, DCTR_FAKE_HERDR_EXIT: '1' })
    assert.equal(outside.code, 0)
    assert.ok(/standing down/.test(outside.out), outside.out)
    assert.equal(outside.calls.length, 0)
    assert.equal(refused.code, 0)
    assert.ok(/herdr refused/.test(refused.out), refused.out)
    assert.equal(refused.calls.length, 1)
  })

  test("clause 1bf: contained inside herdr with a pane, dctr-token 3 1 4 --epic E7 --owed exits 0 standing down as a contained session with no herdr call, and 3 1 4 --epic 'bad id' exits 1 with usage and no herdr call", () => {
    const contained = runToken(['3', '1', '4', '--epic', 'E7', '--owed'], CONTAINED)
    const containedBad = runToken(['3', '1', '4', '--epic', 'bad id'], CONTAINED)
    assert.equal(contained.code, 0)
    assert.ok(/standing down — contained session/.test(contained.out), contained.out)
    assert.equal(contained.calls.length, 0)
    assert.equal(containedBad.code, 1)
    assert.ok(/usage:/.test(containedBad.out), containedBad.out)
    assert.equal(containedBad.calls.length, 0)
  })

  test('clause 3y: the contained fixture has HERDR_ENV 1, a workspace, a pane and a request directory', () => {
    assert.equal(CONTAINED.HERDR_ENV, '1')
    assert.ok(Boolean(CONTAINED.HERDR_WORKSPACE_ID))
    assert.ok(Boolean(CONTAINED.HERDR_PANE_ID))
    assert.ok(Boolean(CONTAINED.DCTR_VIEW_REQUEST_DIR))
  })

  test('clause 1hc4: in herdr-core with the leaked HERDR_*, dctr-token 3 1 4 --epic E7 exits 0 standing down naming herdr-core, with no herdr call', () => {
    const coreToken = runToken(['3', '1', '4', '--epic', 'E7'], CORE_LEAKED)
    assert.equal(coreToken.code, 0)
    assert.ok(/standing down — .*herdr-core/.test(coreToken.out), coreToken.out)
    assert.equal(coreToken.calls.length, 0)
  })

  test('clause 3x: without dctr-token, each bad value fails the ID pattern, E7, code-token and the 24-character epic pass it, and each structural malformed call has bad positionals, a missing value, a repeated flag or an unknown argument', () => {
    const FLAGS_IN_TEST = ['--epic', '--phase', '--owed']
    for (const v of list(BAD_VALUES)) assert.ok(!ID_PATTERN_IN_TEST.test(v), JSON.stringify(v))
    for (const v of ['E7', 'code-token', 'Abbbbbbbbbbbbbbbbbbbbbbb']) assert.ok(ID_PATTERN_IN_TEST.test(v), v)
    assert.equal('Abbbbbbbbbbbbbbbbbbbbbbb'.length, 24)
    for (const a of list(TOKEN_BAD_ARGS.slice(BAD_VALUES.length * 2))) {
      const [p, rest] = [a.slice(0, 3), a.slice(3)]
      const positionalBad = a.length < 3 || p.some((v) => !/^\d+$/.test(v))
      const missingValue = ['--epic', '--phase'].includes(rest.at(-1))
      const repeated = FLAGS_IN_TEST.some((f) => rest.filter((x) => x === f).length > 1)
      const unknown = rest.some((x, i) => !FLAGS_IN_TEST.includes(x) && !['--epic', '--phase'].includes(rest[i - 1]))
      assert.ok(positionalBad || missingValue || repeated || unknown, JSON.stringify(a))
    }
  })
})

// ================================================================ hooks/dctr-seat.codex.selftest.mjs: its process and file clauses, in order

describe('dctr-seat.codex.selftest.mjs, the hook and launchers driven on Codex payloads', () => {
  const SEAT_META = '{"timestamp":"2026-09-28T13:01:37.949Z","ordinal":0,"type":"session_meta","payload":{"session_id":"01a0e81b-2a8b-7240-b94c-ad2ada7813da","id":"01a0e81b-4af7-7330-a113-bad47ba77c3e","parent_thread_id":"01a0e81b-2a8b-7240-b94c-ad2ada7813da","timestamp":"2026-09-28T13:01:37.915Z","cwd":"/tmp/claude-1000/-home-radadmin-claude-projects-doctrine-skills/63c58dae-27b1-41c6-8951-11e87f30cc74/scratchpad/e10probe/work","originator":"codex_exec","cli_version":"0.156.1","source":{"subagent":{"thread_spawn":{"parent_thread_id":"01a0e81b-2a8b-7240-b94c-ad2ada7813da","depth":1,"agent_path":"/root/echo_task","agent_nickname":"Boyle","agent_role":null}}},"thread_source":"subagent","agent_nickname":"Boyle","agent_path":"/root/echo_task","model_provider":"openai","base_instructions":{"text":"You are Codex, an agent based on GPT-6. "}}}'
  const PARENT_META = '{"timestamp":"2026-09-28T13:01:29.812Z","ordinal":0,"type":"session_meta","payload":{"session_id":"01a0e81b-2a8b-7240-b94c-ad2ada7813da","id":"01a0e81b-2a8b-7240-b94c-ad2ada7813da","timestamp":"2026-09-28T13:01:29.615Z","cwd":"/tmp/claude-1000/-home-radadmin-claude-projects-doctrine-skills/63c58dae-27b1-41c6-8951-11e87f30cc74/scratchpad/e10probe/work","originator":"codex_exec","cli_version":"0.156.1","source":"exec","thread_source":"user","model_provider":"openai","base_instructions":{"text":"You are Codex, an agent based on GPT-6. "}}}'
  const SEAT_TASK_STARTED = '{"timestamp":"2026-09-28T13:01:37.950Z","ordinal":1,"type":"event_msg","payload":{"type":"task_started","turn_id":"01a0e81b-4b13-7e01-9757-144fce7e2bae","root_turn_id":"01a0e81b-2b4a-7b93-885d-fe18dcd91f39","started_at":1790600497,"model_context_window":258400,"collaboration_mode_kind":"default"}}'
  const SEAT_TASK = '{"timestamp":"2026-09-28T13:01:39.543Z","ordinal":9,"type":"response_item","payload":{"type":"agent_message","id":"amsg_01a0e81b-5157-77c2-8292-e8f39035110e","author":"/root","recipient":"/root/echo_task","content":[{"type":"input_text","text":"Message Type: NEW_TASK\\nTask name: /root/echo_task\\nSender: /root\\nPayload:\\n"},{"type":"encrypted_content","encrypted_content":"gAAAAABqumUxjAv14XQsDxyUntIWonCOKhZ9OzoaJfpLu_drGokm6B39HoSn5tAJtOdXC1C9_2ALmXpg-NIK9M9Ehx8kU15NI-9jRmpAfAz2ugIGwwrS633WZ-yJ1vGjHS64_udGu5XcXtQDflZWzNg313G-ib2RZMqzryHoC00tVE0pgTHfsziWo2S_mvy4Kk686kvas6Ym"}],"internal_chat_message_metadata_passthrough":{"turn_id":"01a0e81b-4b13-7e01-9757-144fce7e2bae","create_time":1790600499.5431705}}}'
  const SEAT_CALL = '{"timestamp":"2026-09-28T13:01:42.418Z","ordinal":10,"type":"response_item","payload":{"type":"custom_tool_call","id":"ctc_02110f1de8cf318b016aba6535ff5087d0819baa06836c5dda","status":"completed","call_id":"call_jUEy1f2dcNuBFV9H9BmIeTCG","name":"exec","input":"text(await tools.exec_command({cmd:\\"echo sub-ok\\"}));\\n","internal_chat_message_metadata_passthrough":{"turn_id":"01a0e81b-4b13-7e01-9757-144fce7e2bae","create_time":1790600500.2478}}}'
  const SEAT_OUTPUT = '{"timestamp":"2026-09-28T13:01:42.538Z","ordinal":13,"type":"response_item","payload":{"type":"custom_tool_call_output","id":"ctco_01a0e81b-5d0a-7201-a4ea-11b6ee1839b0","call_id":"call_jUEy1f2dcNuBFV9H9BmIeTCG","output":[{"type":"input_text","text":"Script completed\\nWall time 0.1 seconds\\nOutput:\\n"},{"type":"input_text","text":"{\\"chunk_id\\":\\"7f0905\\",\\"wall_time_seconds\\":0.000005053,\\"exit_code\\":0,\\"original_token_count\\":2,\\"output\\":\\"sub-ok\\\\n\\"}"}],"internal_chat_message_metadata_passthrough":{"turn_id":"01a0e81b-4b13-7e01-9757-144fce7e2bae","create_time":1790600502.5386221}},"metadata":{"client_authored":false,"fallback_token_limit_override":12000}}'
  const SEAT_TOKENS = '{"timestamp":"2026-09-28T13:01:42.539Z","ordinal":14,"type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":16781,"cached_input_tokens":7808,"cache_write_input_tokens":0,"output_tokens":23,"reasoning_output_tokens":0,"total_tokens":16804},"last_token_usage":{"input_tokens":16781,"cached_input_tokens":7808,"cache_write_input_tokens":0,"output_tokens":23,"reasoning_output_tokens":0,"total_tokens":16804},"model_context_window":258400}}}'
  const SEAT_ANSWER = '{"timestamp":"2026-09-28T13:01:45.302Z","ordinal":16,"type":"response_item","payload":{"type":"message","id":"msg_02110f1de8cf318b016aba65390e1487d0b66f939a39b1c66f","role":"assistant","content":[{"type":"output_text","text":"sub-ok"}],"phase":"final_answer","internal_chat_message_metadata_passthrough":{"turn_id":"01a0e81b-4b13-7e01-9757-144fce7e2bae","create_time":1790600503.06185,"content_item_kinds":["unknown"]}}}'
  const SEAT_DEVELOPER = '{"timestamp":"2026-09-28T13:01:37.951Z","ordinal":2,"type":"response_item","payload":{"type":"message","id":"msg_01a0e81b-5148-7d51-8b01-8eb08a219782","role":"developer","content":[{"type":"input_text","text":"<skills_instructions>\\n## Skills\\nA skill is a set of local instructions to follow that is stored in a `SKILL.md` file."}]}}'
  const PARENT_SPAWN = '{"timestamp":"2026-09-28T13:01:37.899Z","ordinal":12,"type":"response_item","payload":{"type":"function_call","id":"fc_035ff411ef0448be016aba6530d82487d0ad827eac532dc527","name":"spawn_agent","namespace":"collaboration","arguments":"{\\"task_name\\":\\"echo_task\\",\\"fork_turns\\":\\"none\\",\\"message\\":\\"gAAAAABqumUxjAv14XQsDxyUntIWonCOKhZ9OzoaJfpLu_drGokm6B39HoSn5tAJtOdXC1C9_2ALmXpg-NIK9M9Ehx8kU15NI-9jRmpAfAz2ugIGwwrS633WZ-yJ1vGjHS64_udGu5XcXtQDflZWzNg313G-ib2RZMqzryHoC00tVE0pgTHfsziWo2S_mvy4Kk686kvas6Ym\\"}","call_id":"call_SdAv8h0y9zwTrmpiNTHyAPTW","internal_chat_message_metadata_passthrough":{"turn_id":"01a0e81b-2b4a-7b93-885d-fe18dcd91f39","create_time":1790600494.49587}}}'
  const PARENT_SPAWN_OUT = '{"timestamp":"2026-09-28T13:01:37.994Z","ordinal":15,"type":"response_item","payload":{"type":"function_call_output","id":"fco_01a0e81b-4b4a-72e2-b399-f17cd20c6bb5","call_id":"call_SdAv8h0y9zwTrmpiNTHyAPTW","output":"{\\"task_name\\":\\"/root/echo_task\\"}","internal_chat_message_metadata_passthrough":{"turn_id":"01a0e81b-2b4a-7b93-885d-fe18dcd91f39","create_time":1790600497.9947078}},"metadata":{"client_authored":false,"fallback_token_limit_override":12000}}'

  const tmp = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-codex-')))
  const savedTmpdir = process.env.TMPDIR
  after(() => {
    if (savedTmpdir === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = savedTmpdir
    fs.rmSync(tmp, { recursive: true, force: true })
  })
  const ROLLOUTS = path.join(tmp, 'sessions/2026/09/28')
  fs.mkdirSync(ROLLOUTS, { recursive: true })
  const SEAT_ROLLOUT = path.join(ROLLOUTS, 'rollout-2026-09-28T13-01-37-01a0e81b-4af7-7330-a113-bad47ba77c3e.jsonl')
  const PARENT_ROLLOUT = path.join(ROLLOUTS, 'rollout-2026-09-28T13-01-29-01a0e81b-2a8b-7240-b94c-ad2ada7813da.jsonl')
  fs.writeFileSync(SEAT_ROLLOUT, [SEAT_META, SEAT_TASK_STARTED, SEAT_DEVELOPER, SEAT_TASK, SEAT_CALL, SEAT_OUTPUT, SEAT_TOKENS, SEAT_ANSWER].join('\n') + '\n')
  fs.writeFileSync(PARENT_ROLLOUT, [PARENT_META, PARENT_SPAWN, PARENT_SPAWN_OUT].join('\n') + '\n')

  const SESSION = '01a0e81b-2a8b-7240-b94c-ad2ada7813da'
  const AGENT = '01a0e81b-4af7-7330-a113-bad47ba77c3e'
  const START = { session_id: SESSION, turn_id: '01a0e81b-4b13-7e01-9757-144fce7e2bae', transcript_path: SEAT_ROLLOUT, cwd: tmp, hook_event_name: 'SubagentStart', model: 'gpt-6-astra', permission_mode: 'bypassPermissions', agent_id: AGENT, agent_type: 'default' }
  const STOP = { session_id: SESSION, turn_id: '01a0e81b-4b13-7e01-9757-144fce7e2bae', transcript_path: PARENT_ROLLOUT, agent_transcript_path: SEAT_ROLLOUT, cwd: tmp, hook_event_name: 'SubagentStop', model: 'gpt-6-astra', permission_mode: 'bypassPermissions', stop_hook_active: false, agent_id: AGENT, agent_type: 'default', last_assistant_message: 'sub-ok' }
  const OLD = '01a0e81f-1c1d-7422-9a0f-af38eabd85cc', NEW = '01a0e820-6ccd-75b2-a378-924782ef350d'
  const STARTUP = { session_id: OLD, transcript_path: path.join(ROLLOUTS, `rollout-2026-09-28T13-05-48-${OLD}.jsonl`), cwd: tmp, hook_event_name: 'SessionStart', model: 'gpt-6-astra', permission_mode: 'default', source: 'startup' }
  const CLEAR = { session_id: NEW, transcript_path: path.join(ROLLOUTS, `rollout-2026-09-28T13-07-14-${NEW}.jsonl`), cwd: tmp, hook_event_name: 'SessionStart', model: 'gpt-6-astra', permission_mode: 'default', source: 'clear' }
  const CLAUDE_CLEAR = { session_id: 'c1a0de00-0000-4000-8000-000000000001', transcript_path: '/home/u/.claude/projects/-p/c1a0de00-0000-4000-8000-000000000001.jsonl', cwd: tmp, hook_event_name: 'SessionStart', source: 'clear' }
  const CLAUDE_START = { hook_event_name: 'SubagentStart', session_id: 's1', agent_id: 'ad1a7dbb0d453a08d', agent_type: 'Explore', transcript_path: '/home/u/.claude/projects/-proj/4a9392da-bd72-4f3f-9e18-76a56c437909.jsonl' }
  const rec = (line) => JSON.parse(line)

  // Clauses 3a and 3d prove these payloads, written under this describe's temp dir; hooks/dctr-seat.test.mjs proves its own.
  test("codex clause 3a: the Codex SubagentStart names its own rollout and no agent_transcript_path, the SubagentStop names the parent's rollout and the seat's as agent_transcript_path, and the Claude SubagentStart's transcript is not a rollout", () => {
    assert.ok(path.basename(START.transcript_path).startsWith('rollout-'))
    assert.ok(!('agent_transcript_path' in START))
    assert.ok(path.basename(STOP.transcript_path).startsWith('rollout-'))
    assert.equal(STOP.agent_transcript_path, START.transcript_path)
    assert.ok(!path.basename(CLAUDE_START.transcript_path).startsWith('rollout-'))
  })

  test("codex clause 3b: the seat rollout's first line is a session_meta with agent_path /root/echo_task, and the parent's is a session_meta with no agent_path", () => {
    assert.equal(rec(SEAT_META).type, 'session_meta')
    assert.equal(rec(SEAT_META).payload.agent_path, '/root/echo_task')
    assert.equal(rec(PARENT_META).type, 'session_meta')
    assert.ok(!('agent_path' in rec(PARENT_META).payload))
  })

  test("codex clause 3c: the tool output line's second part is JSON whose output is sub-ok and a newline, beside a chunk_id field", () => {
    assert.equal(JSON.parse(rec(SEAT_OUTPUT).payload.output[1].text).output, 'sub-ok\n')
    assert.ok(/chunk_id/.test(rec(SEAT_OUTPUT).payload.output[1].text))
  })

  test('codex clause 3d: the /clear fixture has source clear, the startup one source startup, their session ids differ, and the /clear fixture has no agent_id', () => {
    assert.equal(CLEAR.source, 'clear')
    assert.equal(STARTUP.source, 'startup')
    assert.notEqual(CLEAR.session_id, STARTUP.session_id)
    assert.ok(!('agent_id' in CLEAR))
  })

  // Codex clauses 2a, 1a, 1b, 2c, 1h, 1i, 1j and 1k call decisions in process, so they are in hooks/dctr-seat.test.mjs, over
  // payloads naming rollouts never written and a cwd never created. The old clauses ran 1a and 1b once both rollouts were
  // on disk, and 2c and 1h on payloads whose cwd existed, so those four also run here, after clause 3d as in the old order.
  test('codex clause 1a: with the seat\'s and the parent\'s rollouts written, the Codex SubagentStart reads as codex and its seat transcript is the seat rollout it names', () => {
    assert.ok(fs.existsSync(SEAT_ROLLOUT), SEAT_ROLLOUT)
    assert.ok(fs.existsSync(PARENT_ROLLOUT), PARENT_ROLLOUT)
    assert.deepStrictEqual({ host: hostOf(START), transcript: seatTranscriptPath(START) }, { host: 'codex', transcript: SEAT_ROLLOUT })
  })

  test("codex clause 1b: with the seat's and the parent's rollouts written, the Codex SubagentStop, whose transcript_path is the parent's rollout, reads as codex and its seat transcript is the seat rollout's path", () => {
    assert.ok(fs.existsSync(SEAT_ROLLOUT), SEAT_ROLLOUT)
    assert.ok(fs.existsSync(PARENT_ROLLOUT), PARENT_ROLLOUT)
    assert.equal(hostOf(STOP), 'codex')
    assert.equal(seatTranscriptPath(STOP), SEAT_ROLLOUT)
  })

  test('codex clause 2c: clearSweepSkip of the Codex SessionStart with source clear, whose cwd is this describe\'s temp directory, is null', () => {
    assert.ok(fs.statSync(CLEAR.cwd).isDirectory(), CLEAR.cwd)
    assert.equal(clearSweepSkip(CLEAR), null)
  })

  test("codex clause 1h: with cwd this describe's temp directory, clearSweepSkip is 'source is startup, not clear' for the Codex startup, 'a subagent event' for the /clear carrying a seat's agent_id, and 'not a Codex session; Claude Code sweeps on SessionEnd' for the Claude Code /clear, whose restoreSkip is null", () => {
    for (const p of [STARTUP, CLEAR, CLAUDE_CLEAR]) assert.ok(fs.statSync(p.cwd).isDirectory(), p.cwd)
    assert.deepStrictEqual({
      startup: clearSweepSkip(STARTUP), seat: clearSweepSkip({ ...CLEAR, agent_id: AGENT }), claude: clearSweepSkip(CLAUDE_CLEAR), restore: restoreSkip(CLAUDE_CLEAR),
    }, { startup: 'source is startup, not clear', seat: 'a subagent event', claude: 'not a Codex session; Claude Code sweeps on SessionEnd', restore: null })
  })

  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
  const calls = path.join(tmp, 'calls')
  fs.writeFileSync(path.join(bin, 'herdr'), `#!/usr/bin/env bash
echo "$@" >> ${shq(calls)}
case "$1 $2" in
  "pane get") echo '{"result":{"pane":{"pane_id":"'"$3"'","focused":false}}}'; exit 0 ;;
  "pane layout") echo '{"result":{"layout":{"panes":[{"pane_id":"w1:p1","rect":{"height":56}}]}}}'; exit 0 ;;
  "pane split") echo '{"result":{"pane":{"pane_id":"w1:pS"}}}'; exit 0 ;;
  "tab create") echo '{"result":{"tab":{"tab_id":"w1:tT"},"root_pane":{"pane_id":"w1:pT"}}}'; exit 0 ;;
  *) echo '{"result":{}}'; exit 0 ;;
esac
`)
  fs.chmodSync(path.join(bin, 'herdr'), 0o755)
  const env = (extra = {}) => ({ ...clean(), PATH: `${bin}:${process.env.PATH}`, TMPDIR: tmp, HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p1', DCTR_VIEW_REQUEST_DIR: '', CLAUDE_CONFIG_DIR: '', CLAUDE_CODE_SESSION_ID: '', ...extra })
  proveRecorder('herdr', env(), calls)
  const run = (payload, extra) => {
    try { return { code: 0, out: execFileSync('node', [HOOK], { timeout: 30000, input: JSON.stringify(payload), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env: env(extra) }) } }
    catch (e) { return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') } }
  }
  const runTimed = async (payload) => {
    const child = spawn('node', [STDIN_READY, HOOK], { stdio: ['pipe', 'ignore', 'ignore', 'pipe'], env: env() })
    const exit = new Promise((resolve) => child.on('exit', (code) => resolve(code)))
    const booted = await new Promise((resolve) => { const t = setTimeout(() => resolve(false), 30000); child.stdio[3].once('data', () => { clearTimeout(t); resolve(true) }) }), t0 = Date.now()
    child.stdin.end(JSON.stringify(payload))
    const bound = setTimeout(() => child.kill('SIGKILL'), 30000)
    const code = await exit
    clearTimeout(bound)
    return { code, booted, took: Date.now() - t0 }
  }
  const callText = () => { try { return fs.readFileSync(calls, 'utf8') } catch { return '' } }
  const stateOf = (sid) => path.join(tmp, `dctr-${sid}`)
  const markerOf = (sid, name) => path.join(stateOf(sid), 'seats', `${name}.json`)
  const indexOf = (pane, sid) => path.join(tmp, 'dctr-by-pane', `${pane.replace(/[^A-Za-z0-9_-]/g, '_')}.${sid}`)
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
  const byPane = path.join(tmp, 'dctr-by-pane')
  const S = {}

  test("codex clause 1l: the Codex SubagentStart exits 0 with no herdr call and writes marker dctr-default-1 naming the seat rollout and agent, with no paneId or label", () => {
    fs.writeFileSync(calls, '')
    const r = run(START)
    S.m = readJson(markerOf(SESSION, 'dctr-default-1'))
    const m = S.m
    assert.equal(r.code, 0, r.out)
    assert.equal(callText(), '')
    assert.equal(m?.file, SEAT_ROLLOUT)
    assert.equal(m?.agent_id, AGENT)
    assert.ok(!('paneId' in m), JSON.stringify(m))
    assert.ok(!('label' in m), JSON.stringify(m))
  })

  test('codex clause 1m: that marker has no sessionPane and no pane index entry was written', () => {
    assert.ok(S.m, 'clause 1l wrote no marker')
    assert.ok(!('sessionPane' in S.m), JSON.stringify(S.m))
    assert.ok(!fs.existsSync(byPane))
  })

  test('codex clause 1af: the Codex SubagentStart of session u1a0de00-... under Claude Code session c1a0de00-... exits 0 with no herdr call, no seats directory and no pane index entry', () => {
    fs.rmSync(byPane, { recursive: true, force: true })
    fs.writeFileSync(calls, '')
    const under = run({ ...START, session_id: 'u1a0de00-0000-4000-8000-00000000000f' }, { CLAUDE_CODE_SESSION_ID: 'c1a0de00-0000-4000-8000-00000000000f' })
    assert.equal(under.code, 0, under.out)
    assert.equal(callText(), '')
    assert.ok(!fs.existsSync(path.join(stateOf('u1a0de00-0000-4000-8000-00000000000f'), 'seats')))
    assert.ok(!fs.existsSync(byPane))
  })

  test('codex clause 2h: a Claude Code Explore SubagentStart of session claude-s1 writes no pane index entry', () => {
    run({ ...CLAUDE_START, session_id: 'claude-s1' })
    assert.ok(!fs.existsSync(byPane), String(fs.existsSync(byPane) && fs.readdirSync(byPane)))
  })

  test("codex clause 1n: the seat's Codex SubagentStop exits 0 with no herdr call and removes marker dctr-default-1", () => {
    fs.rmSync(stateOf('claude-s1'), { recursive: true, force: true })
    fs.writeFileSync(calls, '')
    const s = run(STOP)
    assert.equal(s.code, 0, s.out)
    assert.equal(callText(), '')
    assert.ok(!fs.existsSync(markerOf(SESSION, 'dctr-default-1')))
  })

  const views = path.join(tmp, 'views')
  const CONTAINED_ENV = { DCTR_VIEW_REQUEST_DIR: views, HERDR_ENV: '', HERDR_PANE_ID: '', HERDR_WORKSPACE_ID: '' }

  test('codex clause 1p: contained (DCTR_VIEW_REQUEST_DIR set, herdr variables empty), the Codex SubagentStart exits 0 with no herdr call and no view request', () => {
    fs.writeFileSync(calls, '')
    fs.mkdirSync(views)
    const r = run(START, CONTAINED_ENV)
    assert.equal(r.code, 0, r.out)
    assert.equal(callText(), '')
    assert.equal(fs.readdirSync(views).length, 0)
  })

  test('codex clause 1q: contained, its SubagentStop writes no view request and makes no herdr call', () => {
    run(STOP, CONTAINED_ENV)
    assert.equal(fs.readdirSync(views).length, 0)
    assert.equal(callText(), '')
  })

  const gatesDir = path.join(tmp, 'dctr-gates')
  const stage = () => {
    for (const sid of [OLD, 'other-pane-session', NEW]) fs.rmSync(stateOf(sid), { recursive: true, force: true })
    fs.rmSync(gatesDir, { recursive: true, force: true })
    fs.mkdirSync(path.join(stateOf(OLD), 'seats'), { recursive: true })
    fs.writeFileSync(markerOf(OLD, 'dctr-default-1'), JSON.stringify({ agent: 'dctr-default-1', agent_id: 'a-old', role: 'default', n: 1, tabId: null, paneId: 'w1:s1', file: '/t/r.jsonl', label: 'default · echo_task', sessionPane: 'w1:p1' }))
    const out = path.join(tmp, 'running-gate.out'); fs.rmSync(`${out}.result`, { force: true })
    fs.writeFileSync(markerOf(OLD, 'dctr-gate-1'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', n: 1, tabId: null, paneId: 'w1:g1', file: out, label: 'probe', sessionPane: 'w1:p1' }))
    fs.mkdirSync(path.join(stateOf('other-pane-session'), 'seats'), { recursive: true })
    fs.writeFileSync(markerOf('other-pane-session', 'dctr-default-1'), JSON.stringify({ agent: 'dctr-default-1', agent_id: 'a-other', role: 'default', n: 1, tabId: null, paneId: 'w1:o1', file: '/t/o.jsonl', sessionPane: 'w1:p9' }))
    fs.rmSync(byPane, { recursive: true, force: true }); fs.mkdirSync(byPane)
    fs.writeFileSync(indexOf('w1:p1', OLD), ''); fs.writeFileSync(indexOf('w1:p9', 'other-pane-session'), '')
    fs.writeFileSync(calls, '')
  }
  const movedGate = path.join(gatesDir, `${OLD}.dctr-gate-1.json`)

  test('codex clause 3f: staged, the ending session OLD holds a seat marker and a gate marker with no result file, both naming session pane w1:p1, and other-pane-session a marker naming w1:p9', () => {
    stage()
    assert.equal(readJson(markerOf(OLD, 'dctr-default-1'))?.sessionPane, 'w1:p1')
    assert.equal(readJson(markerOf(OLD, 'dctr-gate-1'))?.sessionPane, 'w1:p1')
    assert.ok(!fs.existsSync(`${readJson(markerOf(OLD, 'dctr-gate-1'))?.file}.result`))
    assert.equal(readJson(markerOf('other-pane-session', 'dctr-default-1'))?.sessionPane, 'w1:p9')
  })

  test("codex clause 1r: a Codex /clear SessionStart from pane w1:p1 exits 0, closes pane w1:s1 the pre-cut seat marker names, never closes gate pane w1:g1, and moves that gate's marker naming w1:g1", async () => {
    stage()
    S.r = await runTimed(CLEAR)
    const r = S.r
    assert.equal(r.code, 0)
    assert.ok(/^pane close w1:s1$/m.test(callText()), callText())
    assert.ok(!/close w1:g1/.test(callText()), callText())
    assert.equal(readJson(movedGate)?.paneId, 'w1:g1')
  })

  test("codex clause 1s: after it, OLD's state directory is gone, other-pane-session's marker stays, and pane w1:o1 was never named in a herdr call", () => {
    assert.ok(!fs.existsSync(stateOf(OLD)))
    assert.ok(fs.existsSync(markerOf('other-pane-session', 'dctr-default-1')))
    assert.ok(!/w1:o1/.test(callText()), callText())
  })

  test('codex clause 1t: that /clear hook booted and exited under 1500 ms from its payload', () => {
    assert.ok(S.r, 'clause 1r did not run the hook')
    assert.ok(S.r.booted, `booted ${S.r.booted}`)
    assert.ok(S.r.took < 1500, `took ${S.r.took}ms`)
  })

  test("codex clause 1z: the next /clear drops OLD's pane index entry, which existed before it, and keeps other-pane-session's", () => {
    const hadEntry = fs.existsSync(indexOf('w1:p1', OLD))
    run(CLEAR)
    assert.ok(hadEntry)
    assert.ok(!fs.existsSync(indexOf('w1:p1', OLD)))
    assert.ok(fs.existsSync(indexOf('w1:p9', 'other-pane-session')))
  })

  test("codex clause 2d: staged, a Codex startup SessionStart exits 0 with no herdr call and OLD's seat marker stays", () => {
    stage()
    const r = run(STARTUP)
    assert.equal(r.code, 0, r.out)
    assert.equal(callText(), '')
    assert.ok(fs.existsSync(markerOf(OLD, 'dctr-default-1')))
  })

  test("codex clause 2e: staged, a Claude Code SessionStart after /clear exits 0 with no herdr call and OLD's seat marker stays", () => {
    stage()
    const c = run(CLAUDE_CLEAR)
    assert.equal(c.code, 0, c.out)
    assert.equal(callText(), '')
    assert.ok(fs.existsSync(markerOf(OLD, 'dctr-default-1')))
  })

  test("codex clause 2f: staged, a Codex /clear from pane w1:p7 exits 0 with no close call and OLD's seat marker stays", () => {
    stage()
    const n = run(CLEAR, { HERDR_PANE_ID: 'w1:p7' })
    assert.equal(n.code, 0, n.out)
    assert.ok(!/close/.test(callText()), callText())
    assert.ok(fs.existsSync(markerOf(OLD, 'dctr-default-1')))
  })

  test("codex clause 1u: staged with OLD's placement lock held by this live process, the Codex /clear boots, exits 0 under 1500 ms from its payload, and closes nothing", async () => {
    stage()
    fs.mkdirSync(path.join(stateOf(OLD), 'placement.lock')); fs.writeFileSync(path.join(stateOf(OLD), 'placement.lock', 'pid'), String(process.pid))
    const r = await runTimed(CLEAR)
    assert.ok(r.booted, `booted ${r.booted}`)
    assert.equal(r.code, 0)
    assert.ok(r.took < 1500, `took ${r.took}ms`)
    assert.ok(!/close/.test(callText()), callText())
  })

  test("codex clause 1v: once that lock is removed, within 5 s the detached sweep closes pane w1:s1, moves the gate and removes OLD's state directory", () => {
    fs.rmSync(path.join(stateOf(OLD), 'placement.lock'), { recursive: true, force: true })
    assert.ok(waitFor(() => /^pane close w1:s1$/m.test(callText()) && fs.existsSync(movedGate) && !fs.existsSync(stateOf(OLD)), 5000),
      `calls: ${callText()}; moved ${fs.existsSync(movedGate)}; old ${fs.existsSync(stateOf(OLD))}`)
  })

  // ---- the gate launcher from a Codex shell
  const genv = env({ CLAUDE_CODE_SESSION_ID: '', CODEX_SESSION_ID: SESSION, CODEX_THREAD_ID: SESSION })
  const execOut = (args, e) => { try { return execFileSync('node', args, { encoding: 'utf8', timeout: 30000, env: e }) } catch (err) { return String(err.stdout || '') + String(err.stderr || '') } }
  const resultOf = (out) => { try { return fs.readFileSync(`${out}.result`, 'utf8') } catch { return '' } }
  const init = path.join(tmp, 'pid1-init')
  const pid1 = path.join(tmp, 'pid1')
  const G = {}

  test('codex clause 1w: dctr-gate probe launched from a Codex shell (CODEX_SESSION_ID, empty Claude id) in pane w1:p1 is placed in pane w1:pS, renames it probe, and writes a marker labelled probe with session pane w1:p1 and a pane index entry for that session', () => {
    const out = path.join(tmp, 'g', 'probe.out')
    fs.rmSync(byPane, { recursive: true, force: true })
    fs.writeFileSync(calls, '')
    const so = execOut([GATE, 'probe', out, '--', 'true'], genv)
    const m = readJson(markerOf(SESSION, 'dctr-gate-1'))
    assert.ok(/running in pane w1:pS/.test(so), so)
    assert.ok(/^pane rename w1:pS probe$/m.test(callText()), callText())
    assert.equal(m?.label, 'probe')
    assert.equal(m?.sessionPane, 'w1:p1')
    assert.ok(fs.existsSync(indexOf('w1:p1', SESSION)))
  })

  test('codex clause 2g: contained with PID 1 an init, the gate runs detached, its result reaches exit=0, and herdr is never called', () => {
    fs.rmSync(stateOf(SESSION), { recursive: true, force: true })
    fs.writeFileSync(calls, '')
    const out2 = path.join(tmp, 'g', 'contained.out')
    fs.writeFileSync(init, '/sbin/init\0splash\0')
    const so2 = execOut([GATE, 'probe', out2, '--', 'true'], { ...genv, DCTR_PID1_FILE: init, DCTR_VIEW_REQUEST_DIR: views })
    assert.ok(/running detached/.test(so2), so2)
    assert.ok(waitFor(() => /^exit=0$/m.test(resultOf(out2))), resultOf(out2))
    assert.equal(callText(), '')
  })

  test("codex clause 1x: contained with PID 1 codex-linux-sandbox, the gate runs in the foreground, its result holds exit=0 when the launcher returns, and herdr is never called", () => {
    fs.writeFileSync(pid1, `codex-linux-sandbox\0--sandbox-policy-cwd\0${tmp}\0`)
    fs.writeFileSync(calls, '')
    const out3 = path.join(tmp, 'g', 'sandboxed.out')
    const so3 = execOut([GATE, 'probe', out3, '--', 'true'], { ...genv, DCTR_PID1_FILE: pid1, DCTR_VIEW_REQUEST_DIR: views })
    const resultAtExit = resultOf(out3)
    assert.ok(/ran in the foreground/.test(so3), so3)
    assert.ok(/^exit=0$/m.test(resultAtExit), JSON.stringify(resultAtExit))
    assert.equal(callText(), '')
  })

  test("codex clause 1y: gateWaits is true for the sandbox PID 1 file, and false for the init file, '', null, /sbin/init splash, /usr/bin/codex exec and a bash -c naming the sandbox only as an argument", () => {
    assert.ok(gateWaits(fs.readFileSync(pid1, 'utf8')))
    assert.ok(!gateWaits(fs.readFileSync(init, 'utf8')))
    assert.ok(!gateWaits(''))
    assert.ok(!gateWaits(null))
    assert.ok(!gateWaits('/sbin/init\0splash\0'))
    assert.ok(!gateWaits('/usr/bin/codex\0exec\0'))
    assert.ok(!gateWaits('bash\0-c\0codex-linux-sandbox --x\0'))
  })

  test('codex clause 1ac0: placeSkipReason of the red-team environment is null with HC_TERMINAL_ID t1 set and not null without it', () => {
    fs.rmSync(stateOf(SESSION), { recursive: true, force: true })
    fs.writeFileSync(calls, '')
    G.rtEnv = { ...genv, HC_TERMINAL_ID: 't1', DCTR_PID1_FILE: init }
    for (const k of ['HERDR_ENV', 'HERDR_PANE_ID', 'HC_TERMINAL_ID', 'CLAUDE_CODE_SESSION_ID']) delete G.rtEnv[k]
    assert.equal(placeSkipReason({ ...G.rtEnv, HC_TERMINAL_ID: 't1' }), null)
    assert.notEqual(placeSkipReason(G.rtEnv), null)
  })

  test('codex clause 1ac: the red-team launch (sleep 2; echo verdict) from the Codex shell runs detached, leaving gate marker dctr-gate-1, detached, pane empty, its out file and label red-team, which liveWork reports live, sideOccupants gives no column slot, sweepAction leaves, and no herdr call', () => {
    G.out4 = path.join(tmp, 'g', 'red-team.out')
    const so4 = execOut([GATE, 'red-team', G.out4, '--', 'sh', '-c', 'sleep 2; echo verdict'], G.rtEnv)
    process.env.TMPDIR = tmp
    const m4 = readJson(markerOf(SESSION, 'dctr-gate-1'))
    const live4 = liveWork(SESSION)
    const cols4 = sideOccupants(m4 ? [m4] : [], [{ pane_id: 'w1:p1' }])
    assert.ok(/running detached/.test(so4), so4)
    assert.equal(m4?.role, 'gate')
    assert.equal(m4.detached, true)
    assert.equal(m4.paneId, '')
    assert.equal(m4.file, G.out4)
    assert.equal(m4.label, 'red-team')
    assert.equal(live4, 'gate dctr-gate-1 is live')
    assert.ok(Array.isArray(cols4))
    assert.equal(cols4.length, 0)
    assert.equal(sweepAction(m4, false), 'leave')
    assert.equal(callText(), '')
  })

  test('codex clause 1ad: within 15 s its result holds exit=0, within 5 s more its marker is gone, and the session has no live work', () => {
    const done4 = waitFor(() => /^exit=0$/m.test(resultOf(G.out4)), 15000)
    const gone4 = waitFor(() => !fs.existsSync(markerOf(SESSION, 'dctr-gate-1')), 5000)
    assert.ok(done4)
    assert.ok(gone4)
    assert.equal(liveWork(SESSION), null)
  })

  const DS = 'd5e5510a-0000-4000-8000-00000000000e'
  const CL = 'c1a0de00-0000-4000-8000-00000000000d'

  test("codex clause 1ae: SessionEnd of session d5e5510a-..., whose only marker is a running detached gate, exits 0, removes that marker, moves nothing and makes no herdr call", () => {
    fs.writeFileSync(calls, '')
    const out5 = path.join(tmp, 'g', 'claude-detached.out')
    try { execFileSync('node', [GATE, 'probe', out5, '--', 'true'], { encoding: 'utf8', timeout: 30000, env: { ...G.rtEnv, CLAUDE_CODE_SESSION_ID: CL } }) } catch { /* clause 2j reports it */ }
    waitFor(() => fs.existsSync(`${out5}.result`))
    fs.mkdirSync(path.join(stateOf(DS), 'seats'), { recursive: true })
    fs.writeFileSync(markerOf(DS, 'dctr-gate-1'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', n: 1, tabId: '', paneId: '', file: path.join(tmp, 'g', 'never.out'), label: 'red-team', detached: true }))
    fs.writeFileSync(calls, '')
    const endRun = run({ session_id: DS, transcript_path: path.join(ROLLOUTS, `rollout-2026-09-28T13-05-48-${DS}.jsonl`), cwd: tmp, hook_event_name: 'SessionEnd', reason: 'other' })
    assert.equal(endRun.code, 0, endRun.out)
    assert.ok(!fs.existsSync(path.join(stateOf(DS), 'seats', 'dctr-gate-1.json')))
    assert.ok(!fs.existsSync(path.join(tmp, 'dctr-gates', `${DS}.dctr-gate-1.json`)))
    assert.equal(callText(), '')
  })

  test("codex clause 2j: the detached gate from the Claude Code shell (session c1a0de00-...d) wrote no seats directory, and codexShell is truthy for a Codex id alone and falsy with a Claude id beside it and with neither", () => {
    assert.ok(!fs.existsSync(path.join(stateOf(CL), 'seats')))
    assert.ok(codexShell({ CODEX_SESSION_ID: 'x' }))
    assert.ok(!codexShell({ CODEX_SESSION_ID: 'x', CLAUDE_CODE_SESSION_ID: 'c' }))
    assert.ok(!codexShell({}))
  })

  test('codex clause 3g: without the launcher, the red-team environment names the Codex session and has no HERDR_ENV, HERDR_PANE_ID or Claude id, and the init PID 1 file does not start codex-linux-sandbox', () => {
    assert.equal(G.rtEnv.CODEX_SESSION_ID, SESSION)
    assert.ok(!('HERDR_ENV' in G.rtEnv))
    assert.ok(!('HERDR_PANE_ID' in G.rtEnv))
    assert.ok(!('CLAUDE_CODE_SESSION_ID' in G.rtEnv))
    assert.ok(!fs.readFileSync(init, 'utf8').startsWith('codex-linux-sandbox'))
  })

  test("codex clause 1ab: dctr-pane open box from a Codex shell in pane w1:p1 exits 0, is not refused for want of a Claude id, splits pane w1:p1 and creates that Codex session's state directory", () => {
    fs.rmSync(stateOf(SESSION), { recursive: true, force: true })
    fs.writeFileSync(calls, '')
    let r = { code: 0, out: '' }
    try { r.out = execFileSync('node', [path.join(HERE, 'dctr-pane.mjs'), 'open', 'box', path.join(tmp, 'pane', 'box.log'), 'true'], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'], env: env({ CLAUDE_CODE_SESSION_ID: '', CODEX_SESSION_ID: SESSION }) }) }
    catch (e) { r = { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') } }
    assert.equal(r.code, 0, r.out)
    assert.ok(!/no CLAUDE_CODE_SESSION_ID/.test(r.out), r.out)
    assert.ok(/^pane split w1:p1 /m.test(callText()), callText())
    assert.ok(fs.existsSync(stateOf(SESSION)))
  })
})

// ================================================================ hooks/dctr-seat.contained.selftest.mjs, in its order

describe('dctr-seat.contained.selftest.mjs, the hook as hooks.json registers it with tripwire herdr, hc and herdr-app', () => {
  const tmp = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-contained-')))
  after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const bridge = path.join(tmp, 'bridge'); fs.mkdirSync(bridge)
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
  const tripwire = path.join(tmp, 'host-calls')
  for (const name of ['herdr', 'hc', 'herdr-app']) {
    fs.writeFileSync(path.join(bin, name), `#!/bin/sh\necho "${name} $*" >> ${shq(tripwire)}\nexit 0\n`)
    fs.chmodSync(path.join(bin, name), 0o755)
  }
  const hostCalls = () => { try { return fs.readFileSync(tripwire, 'utf8').split('\n').filter(Boolean) } catch { return [] } }
  const HOOKS = JSON.parse(fs.readFileSync(path.join(HERE, 'hooks.json'), 'utf8')).hooks
  const takes = (m, subject) => !m || m === '*' || new RegExp(`^(?:${m})$`).test(subject)
  // Each registered command runs as hooks.json writes it, from this process's working directory, with CLAUDE_PLUGIN_ROOT
  // in its environment set to plugin, a directory in tmp whose hooks/ links to this file's folder, so it runs the hook
  // beside this file even where that folder is not named hooks (the by-file oracle's copies are not). The shell expands
  // "${CLAUDE_PLUGIN_ROOT}" inside the command's double quotes, which keeps every byte of the path literal.
  const plugin = path.join(tmp, 'plugin'); fs.mkdirSync(plugin); fs.symlinkSync(HERE, path.join(plugin, 'hooks'))
  const registered = (ev, subject = '') => (HOOKS[ev] ?? []).filter((g) => takes(g.matcher, subject)).flatMap((g) => g.hooks.map((h) => h.command))
  const HOSTS = {
    tui: { HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HERDR_PANE_ID: 'P1', HERDR_WORKSPACE_ID: 'S1' },
    core: { HC_TERMINAL_ID: 't1', TERM_PROGRAM: 'ghostty' },
    contained: { DCTR_VIEW_REQUEST_DIR: bridge, HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HERDR_PANE_ID: 'P1', HERDR_WORKSPACE_ID: 'S1' },
    'contained-core': { DCTR_VIEW_REQUEST_DIR: bridge, HC_TERMINAL_ID: 't1', TERM_PROGRAM: 'ghostty' },
  }
  const SEATS = [['a1', 'general-purpose'], ['c1', 'codex:codex-rescue']]
  const envFor = (host, session) => ({ ...clean(), PATH: `${bin}:${process.env.PATH}`, TMPDIR: path.join(tmp, session), CLAUDE_CONFIG_DIR: path.join(tmp, 'cfg'), ...HOSTS[host] })
  for (const name of ['herdr', 'hc', 'herdr-app']) proveRecorder(name, envFor('tui', 's0'), tripwire)
  const fire = (host, session, ev, agent, type) => {
    fs.mkdirSync(path.join(tmp, session), { recursive: true })
    const input = JSON.stringify({ hook_event_name: ev, session_id: session, cwd: tmp, transcript_path: path.join(tmp, 't.jsonl'), ...(agent ? { agent_id: agent, agent_type: type } : { reason: 'other' }) })
    return registered(ev, agent ? type : 'other').map((cmd) => spawnSync('sh', ['-c', cmd], { input, env: { ...envFor(host, session), CLAUDE_PLUGIN_ROOT: plugin }, encoding: 'utf8', timeout: 30000 }).status)
  }
  const markers = (session) => { try { return fs.readdirSync(path.join(tmp, session, `dctr-${session}`, 'seats')).filter((f) => f.endsWith('.json')) } catch { return [] } }
  const markerOf = (session, name) => { try { return JSON.parse(fs.readFileSync(path.join(tmp, session, `dctr-${session}`, 'seats', `${name}.json`), 'utf8')) } catch { return null } }
  const JOBS = path.join(tmp, 'cfg', 'plugins', 'data', 'codex-openai-codex', 'state', `${path.basename(tmp)}-h1`, 'jobs')
  const JOB = path.join(JOBS, 'task-1.json')
  const putJob = () => { fs.mkdirSync(JOBS, { recursive: true }); fs.writeFileSync(JOB, JSON.stringify({ id: 'task-1', status: 'running', workspaceRoot: tmp, createdAt: new Date().toISOString() })) }

  for (const host of ['tui', 'core']) {
    const H = { exits: [], afterStart: [] }
    const session = `s1-${host}`
    test(`contained clause 3${host}: in ${host === 'tui' ? 'the herdr TUI' : 'herdr-core'}, after a general-purpose and a codex seat's registered starts and stops with the codex job running, the general-purpose marker is gone and the codex marker stays, agent c1, naming its job`, () => {
      fs.rmSync(tripwire, { force: true }); putJob()
      for (const [a, t] of list(SEATS)) { H.exits.push(...fire(host, session, 'SubagentStart', a, t)); H.afterStart.push(markers(session).length) }
      for (const [a, t] of SEATS) H.exits.push(...fire(host, session, 'SubagentStop', a, t))
      const gp = markerOf(session, 'dctr-general-purpose-1'), cx = markerOf(session, 'dctr-codex-codex-rescue-1')
      assert.equal(gp, null, JSON.stringify({ gp, left: markers(session) }))
      assert.equal(cx?.agent_id, 'c1', JSON.stringify(cx))
      assert.equal(cx.codexJob, JOB)
    })
    test(`contained clause 4${host}: and the registered SessionEnd leaves no marker`, () => {
      H.exits.push(...fire(host, session, 'SessionEnd'))
      assert.equal(markers(session).length, 0, markers(session).join(','))
    })
    test(`contained clause 1${host}: in ${host === 'tui' ? 'the herdr TUI' : 'herdr-core'}, those two seats' starts and stops and the SessionEnd called herdr, hc and herdr-app zero times`, () => {
      assert.equal(hostCalls().length, 0, `host calls: ${hostCalls().join(' | ')}`)
    })
    test(`contained clause 2${host}: and the hook ran as registered five times, each exit 0, with 1 then 2 markers after the starts`, () => {
      assert.equal(H.exits.length, 5, JSON.stringify(H.exits))
      assert.ok(H.exits.every((c) => c === 0), JSON.stringify(H.exits))
      assert.equal(JSON.stringify(H.afterStart), '[1,2]')
    })
  }

  for (const host of ['contained', 'contained-core']) {
    test(`contained clause 1${host}: ${host === 'contained' ? 'contained in a herdr TUI pane' : 'contained in a herdr-core terminal'}, a general-purpose and a codex seat's registered starts and stops and the SessionEnd exit 0 five times, write no view request and no seat marker, and call no host`, () => {
      fs.rmSync(tripwire, { force: true }); putJob()
      const session = `s6-${host}`, exits = [], seen = [], marked = []
      for (const [a, t] of list(SEATS)) { exits.push(...fire(host, session, 'SubagentStart', a, t)); seen.push(fs.readdirSync(bridge).filter((f) => f.endsWith('.json')).length); marked.push(markers(session).length) }
      for (const [a, t] of SEATS) exits.push(...fire(host, session, 'SubagentStop', a, t))
      exits.push(...fire(host, session, 'SessionEnd'))
      assert.equal(exits.length, 5, JSON.stringify(exits))
      assert.ok(exits.every((c) => c === 0), JSON.stringify(exits))
      assert.equal(JSON.stringify(seen), '[0,0]')
      assert.equal(JSON.stringify(marked), '[0,0]')
      assert.equal(fs.readdirSync(bridge).length, 0)
      assert.equal(markers(session).length, 0)
      assert.equal(hostCalls().length, 0, hostCalls().join(' | '))
    })
  }

  test('contained clause 1e: contained, a parent SubagentStart with no agent_id writes no view request and calls no host', () => {
    fs.rmSync(tripwire, { force: true })
    spawnSync('node', [HOOK], {
      input: JSON.stringify({ hook_event_name: 'SubagentStart', session_id: 's1', transcript_path: '/x' }),
      env: envFor('contained', 's1'), encoding: 'utf8',
    })
    assert.equal(fs.readdirSync(bridge).length, 0, fs.readdirSync(bridge).join(','))
    assert.equal(hostCalls().length, 0)
  })

  test('contained clause 1f: contained in herdr-core, dctr-gate g -- true exits 0, its result file appears within 8 s, and herdr, hc and herdr-app are called zero times', () => {
    fs.rmSync(tripwire, { force: true })
    const out = path.join(tmp, 'gate.out')
    const r = spawnSync('node', [GATE, 'g', out, '--', 'true'], { env: { ...envFor('core', 's2'), DCTR_VIEW_REQUEST_DIR: bridge, CLAUDE_CODE_SESSION_ID: 's2' }, encoding: 'utf8' })
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`)
    assert.ok(waitFor(() => fs.existsSync(`${out}.result`)))
    assert.equal(hostCalls().length, 0, hostCalls().join(' | '))
  })

  test('contained clause 3f: without the hook, each of the herdr, hc and herdr-app tripwires run with x exits 0 and logs exactly one call', () => {
    for (const name of ['herdr', 'hc', 'herdr-app']) {
      fs.rmSync(tripwire, { force: true })
      const r = spawnSync(path.join(bin, name), ['x'])
      assert.equal(r.status, 0, name)
      assert.equal(hostCalls().length, 1, name)
      fs.rmSync(tripwire, { force: true })
    }
  })

  test('contained clause 3r: hooks.json registers exactly one command for SubagentStart and for SubagentStop of general-purpose and of codex:codex-rescue, and one for SessionEnd with reason other', () => {
    for (const [, t] of list(SEATS)) for (const ev of ['SubagentStart', 'SubagentStop']) assert.equal(registered(ev, t).length, 1, `${ev} ${t}`)
    assert.equal(registered('SessionEnd', 'other').length, 1)
  })

  test("contained clause 3m: the matcher reading does not take general-purpose for Bash|Write, and takes x for '' and for *, and codex:codex-rescue for codex:codex-rescue|Explore", () => {
    assert.ok(!takes('Bash|Write', 'general-purpose'))
    assert.ok(takes('', 'x'))
    assert.ok(takes('*', 'x'))
    assert.ok(takes('codex:codex-rescue|Explore', 'codex:codex-rescue'))
  })
})

// ================================================================ hooks/dctr-seat.teardown.selftest.mjs, in its order

describe('dctr-seat.teardown.selftest.mjs, the marker lifecycle and teardown with a recording herdr', () => {
  const tmp = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-teardown-')))
  const savedTmpdir = process.env.TMPDIR
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
  const calls = path.join(tmp, 'calls')
  const SESSION = 'teardown-session'
  const stateDir = path.join(tmp, `dctr-${SESSION}`)
  const seatsDir = path.join(stateDir, 'seats')
  after(() => {
    if (savedTmpdir === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = savedTmpdir
    try { fs.chmodSync(seatsDir, 0o700) } catch { /* not there */ }
    fs.rmSync(tmp, { recursive: true, force: true })
  })
  // The selftest's fake herdr: two close failures (DCTR_TEST_CLOSE_FAILS a transport error, DCTR_TEST_CLOSE_GONE an
  // answer: pane_not_found or tab_not_found), lookup failures for pane get and tab get, and a record replaced during a lookup.
  fs.writeFileSync(path.join(bin, 'herdr'), `#!/usr/bin/env bash
echo "$@" >> ${shq(calls)}
if [ "$1 $2" = "pane get" ] && [ "$3" = "$DCTR_TEST_REPLACE_ON_GET" ]; then
  printf '%s' "$DCTR_TEST_STEAL_RECORD" > "$DCTR_TEST_REPLACE_FILE"
fi
if [ "$1 $2" = "pane close" ] && [ "$3" = "$DCTR_TEST_CLOSE_FAILS" ]; then
  echo '{"error":{"code":"transport_error","message":"no"}}' >&2; exit 1
fi
if [ "$1 $2" = "pane close" ] && [ "$3" = "$DCTR_TEST_CLOSE_GONE" ]; then
  echo '{"error":{"code":"pane_not_found","message":"pane '"$3"' not found"},"id":"cli:pane:close"}' >&2; exit 1
fi
if [ "$1 $2" = "tab close" ] && [ "$3" = "$DCTR_TEST_CLOSE_GONE" ]; then
  echo '{"error":{"code":"tab_not_found","message":"tab '"$3"' not found"},"id":"cli:tab:close"}' >&2; exit 1
fi
if [ "$1 $2" = "pane get" ] && [ "$3" = "$DCTR_TEST_GET_FAILS" ]; then
  echo '{"error":{"code":"transport_error","message":"no route to server"}}' >&2; exit 1
fi
if [ "$1 $2" = "pane get" ] && [ "$3" = "$DCTR_TEST_GET_GONE" ]; then
  echo '{"error":{"code":"pane_not_found","message":"pane '"$3"' not found"},"id":"cli:pane:get"}' >&2; exit 1
fi
if [ "$1 $2" = "tab get" ] && [ "$3" = "$DCTR_TEST_TABGET_GONE" ]; then
  echo '{"error":{"code":"tab_not_found","message":"tab '"$3"' not found"},"id":"cli:tab:get"}' >&2; exit 1
fi
if [ "$1 $2" = "tab get" ] && [ "$3" = "$DCTR_TEST_TABGET_FAILS" ]; then
  echo '{"error":{"code":"transport_error","message":"no route to server"}}' >&2; exit 1
fi
case "$1 $2" in
  "pane get") echo '{"result":{"pane":{"pane_id":"'"$3"'","focused":false}}}'; exit 0 ;;
  "pane layout") echo '{"result":{"layout":{"panes":[{"pane_id":"w1:p1","rect":{"height":56}}]}}}'; exit 0 ;;
  "pane split") echo '{"result":{"pane":{"pane_id":"w1:pS"}}}'; exit 0 ;;
  "tab create") echo '{"result":{"tab":{"tab_id":"w1:tT"},"root_pane":{"pane_id":"w1:pT"}}}'; exit 0 ;;
  "tab list") echo '{"result":{"tabs":[]}}'; exit 0 ;;
  *) echo '{"result":{}}'; exit 0 ;;
esac
`)
  fs.chmodSync(path.join(bin, 'herdr'), 0o755)

  const seat = (agent, paneId, agentId) => {
    fs.writeFileSync(path.join(seatsDir, `${agent}.json`), JSON.stringify({ agent, agent_id: agentId ?? `id-${agent}`, role: 'Explore', n: 1, tabId: null, paneId, file: '/t/x.jsonl' }))
  }
  const reset = () => { fs.rmSync(stateDir, { recursive: true, force: true }); fs.mkdirSync(seatsDir, { recursive: true }); fs.writeFileSync(calls, '') }
  const hookEnv = (env = {}) => ({ ...clean(), PATH: `${bin}:${process.env.PATH}`, TMPDIR: tmp, HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p1', DCTR_VIEW_REQUEST_DIR: '', CLAUDE_CONFIG_DIR: '', ...env })
  proveRecorder('herdr', hookEnv(), calls)
  const run = (payload, env = {}) => {
    try {
      return { code: 0, out: execFileSync('node', [HOOK], {
        timeout: 30000,
        input: JSON.stringify({ session_id: SESSION, ...payload }), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
        env: hookEnv(env),
      }) }
    } catch (e) { return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') } }
  }
  const runTimed = async (payload, atStart = () => {}, env = {}) => {
    const child = spawn('node', [STDIN_READY, HOOK], { stdio: ['pipe', 'ignore', 'ignore', 'pipe'], env: hookEnv(env) })
    const exit = new Promise((resolve) => child.on('exit', (code) => resolve(code)))
    const booted = await new Promise((resolve) => { const t = setTimeout(() => resolve(false), 30000); child.stdio[3].once('data', () => { clearTimeout(t); resolve(true) }) }), t0 = Date.now()
    atStart()
    child.stdin.end(JSON.stringify({ session_id: SESSION, ...payload }))
    const bound = setTimeout(() => child.kill('SIGKILL'), 30000)
    const code = await exit
    clearTimeout(bound)
    return { code, booted, t0, took: Date.now() - t0 }
  }
  const called = (re) => { try { return re.test(fs.readFileSync(calls, 'utf8')) } catch { return false } }
  const callLines = (re) => { try { return fs.readFileSync(calls, 'utf8').split('\n').filter((l) => re.test(l)) } catch { return [] } }
  const holdLock = (dir) => { fs.mkdirSync(path.join(dir, 'placement.lock'), { recursive: true }); fs.writeFileSync(path.join(dir, 'placement.lock', 'pid'), String(process.pid)) }
  const hookLog = (dir = stateDir) => { try { return fs.readFileSync(path.join(dir, 'hook.log'), 'utf8') } catch { return '' } }
  const lastLine = (s) => s.trim().split('\n').pop() || '(no log)'
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
  // The selftest's R: a read that throws on a missing or malformed file, where the old clause used it.
  const R = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
  const CLAUDE_T = '/home/u/.claude/projects/-p/s.jsonl'

  // ---- clause 2: a healthy teardown
  test('teardown td1: SessionEnd over seat markers naming panes w1:s1 and w1:s2 closes both', () => {
    reset(); seat('dctr-explore-1', 'w1:s1'); seat('dctr-explore-2', 'w1:s2')
    run({ hook_event_name: 'SessionEnd' })
    assert.ok(called(/pane close w1:s1/), callLines(/./).join(' | '))
    assert.ok(called(/pane close w1:s2/), callLines(/./).join(' | '))
  })
  test('teardown td2: and the state directory is gone', () => {
    assert.ok(!fs.existsSync(stateDir), fs.existsSync(stateDir) ? fs.readdirSync(stateDir).join(',') : '')
  })

  // ---- clause 1: a close that FAILED keeps the record
  test('teardown td3: SessionEnd with the close of w1:s2 failing by a transport error still tries closing w1:s1 and w1:s2', () => {
    reset(); seat('dctr-explore-1', 'w1:s1'); seat('dctr-explore-2', 'w1:s2')
    run({ hook_event_name: 'SessionEnd' }, { DCTR_TEST_CLOSE_FAILS: 'w1:s2' })
    assert.ok(called(/pane close w1:s1/))
    assert.ok(called(/pane close w1:s2/))
  })
  test('teardown td4: and kept the state directory, because a pane may still be on screen', () => {
    assert.ok(fs.existsSync(stateDir))
  })
  test("teardown td5: with dctr-explore-2's marker intact", () => {
    assert.ok(fs.existsSync(path.join(seatsDir, 'dctr-explore-2.json')))
  })

  // ---- clause 1: one unreadable marker
  test("teardown td6: SessionEnd over seat w1:s1 beside a marker that is not JSON still closes w1:s1", () => {
    reset(); seat('dctr-explore-1', 'w1:s1')
    fs.writeFileSync(path.join(seatsDir, 'dctr-broken-9.json'), 'not json at all')
    run({ hook_event_name: 'SessionEnd' })
    assert.ok(called(/pane close w1:s1/))
  })
  test('teardown td7: and nothing was removed: the state directory stays with both markers, dctr-broken-9 and dctr-explore-1, because a record we cannot read is not an answer', () => {
    assert.ok(fs.existsSync(stateDir))
    assert.deepStrictEqual(fs.readdirSync(seatsDir).sort(), ['dctr-broken-9.json', 'dctr-explore-1.json'])
  })

  // ---- clause 1: a pane already GONE is an answer
  test('teardown td8: SessionEnd sweeps the state directory when the only close that threw, of w1:s2, answered pane_not_found', () => {
    reset(); seat('dctr-explore-1', 'w1:s1'); seat('dctr-explore-2', 'w1:s2')
    run({ hook_event_name: 'SessionEnd' }, { DCTR_TEST_CLOSE_GONE: 'w1:s2' })
    assert.ok(!fs.existsSync(stateDir), fs.existsSync(stateDir) ? `kept: ${fs.readdirSync(stateDir).join(',')}` : '')
  })
  test('teardown td9: SessionEnd sweeps the state directory when a marker naming tab w1:t9 answers tab_not_found to the tab close w1:t9 it asks, and asks no pane close', () => {
    reset()
    fs.writeFileSync(path.join(seatsDir, 'dctr-explore-3.json'), JSON.stringify({ agent: 'dctr-explore-3', agent_id: 'id-3', role: 'Explore', n: 3, tabId: 'w1:t9', paneId: null, file: '/t/x.jsonl' }))
    run({ hook_event_name: 'SessionEnd' }, { DCTR_TEST_CLOSE_GONE: 'w1:t9' })
    assert.ok(!fs.existsSync(stateDir), fs.existsSync(stateDir) ? `kept: ${fs.readdirSync(stateDir).join(',')}` : '')
    assert.ok(called(/^tab close w1:t9$/m), callLines(/./).join(' | '))
    assert.ok(!called(/^pane close/m), callLines(/./).join(' | '))
  })

  // ---- clause 1: a reservation that cannot be made stands down
  // td11 and td83 rely on a mode-0500 directory refusing a write. Probed once: a user the mode bit does not stop (root
  // with its override) writes into it, and for that user the refused reservation cannot be staged.
  const modeRefuses = (() => {
    const probe = path.join(tmp, 'mode-probe'); fs.mkdirSync(probe); fs.chmodSync(probe, 0o500)
    try { fs.writeFileSync(path.join(probe, 'probe.tmp'), 'x'); return false } catch { return true } finally { fs.chmodSync(probe, 0o700) }
  })()
  const NO_REFUSAL = !modeRefuses && 'this user can write into a mode-0500 directory, so the refused reservation cannot be staged'
  const T = {}
  test('teardown td10: an Explore SubagentStart with the seats directory mode 0500 exits 0 instead of spinning', () => {
    reset()
    fs.chmodSync(seatsDir, 0o500)
    const r = run({ hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'Explore', transcript_path: CLAUDE_T })
    fs.chmodSync(seatsDir, 0o700)
    T.logged = hookLog()
    assert.equal(r.code, 0, `exit ${r.code}`)
  })
  test('teardown td11: and its hook.log says could not reserve a seat marker (EACCES', { skip: NO_REFUSAL }, () => {
    assert.ok(/could not reserve a seat marker \(EACCES/.test(T.logged), lastLine(T.logged))
  })

  // ---- clause 1: a throw from the hook itself is not logged as herdr refusing
  test('teardown td12: an Explore SubagentStop whose seats path is a file logs a stand-down naming a hook error, not a refusal', () => {
    fs.rmSync(stateDir, { recursive: true, force: true }); fs.mkdirSync(stateDir, { recursive: true }); fs.writeFileSync(seatsDir, 'not a directory'); fs.writeFileSync(calls, '')
    run({ hook_event_name: 'SubagentStop', agent_id: 'a9', agent_type: 'Explore', transcript_path: CLAUDE_T })
    const logged = hookLog()
    assert.ok(/skipped .*hook error: /.test(logged), lastLine(logged))
    assert.ok(!/refused an action/.test(logged), lastLine(logged))
  })
  test('teardown td13: without the hook, reading that seats path as a directory throws ENOTDIR, and the stop called no herdr', () => {
    let code = null; try { fs.readdirSync(seatsDir) } catch (e) { code = e.code }
    assert.equal(code, 'ENOTDIR')
    assert.ok(!called(/./), callLines(/./).join(' | '))
  })

  // ---- clause 1: a seat writes a marker that names no pane, and its stop removes it (S2)
  const WS = path.join(tmp, 'ws', 'doctrine-skills')
  const GP_MARK = path.join(seatsDir, 'dctr-general-purpose-1.json')
  test('teardown td14: a general-purpose SubagentStart (agent gp-1) writes marker dctr-general-purpose-1 with agent_id gp-1, role general-purpose, n 1 and a string file', () => {
    fs.mkdirSync(WS, { recursive: true })
    reset()
    run({ hook_event_name: 'SubagentStart', agent_id: 'gp-1', agent_type: 'general-purpose', transcript_path: CLAUDE_T, cwd: WS })
    T.rec = fs.existsSync(GP_MARK) ? R(GP_MARK) : null
    const rec = T.rec
    assert.equal(rec?.agent, 'dctr-general-purpose-1', JSON.stringify(rec))
    assert.equal(rec.agent_id, 'gp-1')
    assert.equal(rec.role, 'general-purpose')
    assert.equal(rec.n, 1)
    assert.equal(typeof rec.file, 'string')
  })
  test('teardown td15: and the marker has no paneId, tabId, label, sessionPane, terminal or host key', () => {
    assert.ok(T.rec, 'td14 wrote no marker')
    for (const k of ['paneId', 'tabId', 'label', 'sessionPane', 'terminal', 'host']) assert.ok(!(k in T.rec), `${k} in ${JSON.stringify(T.rec)}`)
  })
  test('teardown td16: its SubagentStop removes the marker', () => {
    run({ hook_event_name: 'SubagentStop', agent_id: 'gp-1', agent_type: 'general-purpose', transcript_path: CLAUDE_T, cwd: WS })
    assert.ok(!fs.existsSync(GP_MARK))
  })
  test('teardown td17: and neither the start nor the stop called herdr', () => {
    assert.ok(!called(/./), callLines(/./).join(' | '))
  })

  // ---- clause 1: a codex seat keeps its marker on the job (S3)
  const home = path.join(tmp, 'home')
  const jobs = path.join(home, '.claude', 'plugins', 'data', 'codex-openai-codex', 'state', 'doctrine-skills-0123abcd', 'jobs')
  const foreignJobs = path.join(home, '.claude', 'plugins', 'data', 'codex-openai-codex', 'state', 'elsewhere-ffff0000', 'jobs')
  const foreignJob = path.join(foreignJobs, 'task-foreign.json')
  const CX_MARK = path.join(seatsDir, 'dctr-codex-codex-rescue-1.json')
  const J = {}
  const codexSeat = (id = 'cx-1') => run({ hook_event_name: 'SubagentStart', agent_id: id, agent_type: 'codex:codex-rescue', transcript_path: CLAUDE_T, cwd: WS }, { HOME: home })
  const stop = (cwd, id = 'cx-1') => run({ hook_event_name: 'SubagentStop', agent_id: id, agent_type: 'codex:codex-rescue', transcript_path: CLAUDE_T, cwd }, { HOME: home })
  const setJob = (status) => { const r = { ...R(J.runningJob), status }; fs.writeFileSync(`${J.runningJob}.tmp`, JSON.stringify(r)); fs.renameSync(`${J.runningJob}.tmp`, J.runningJob) }

  test("teardown td18: with job records written now (task-old an hour old and completed, task-other another workspace and newer, task-run this workspace and running, and a newer foreign record), the real codex:codex-rescue SubagentStart writes marker dctr-codex-codex-rescue-1 with agent_id cx-1 and role codex:codex-rescue", () => {
    fs.mkdirSync(WS, { recursive: true })
    fs.mkdirSync(jobs, { recursive: true })
    J.now = Date.now()
    const job = (name, createdAt, workspaceRoot, status) => {
      const logFile = path.join(jobs, `${name}.log`)
      fs.writeFileSync(logFile, `codex output for ${name}\n`)
      fs.writeFileSync(path.join(jobs, `${name}.json`), JSON.stringify({ id: name, workspaceRoot, createdAt: new Date(createdAt).toISOString(), status, pid: null, logFile }))
      return path.join(jobs, `${name}.json`)
    }
    fs.mkdirSync(foreignJobs, { recursive: true })
    fs.writeFileSync(foreignJob, JSON.stringify({ id: 'task-foreign', workspaceRoot: WS, createdAt: new Date(J.now + 5000).toISOString(), status: 'running', pid: null, logFile: path.join(foreignJobs, 'task-foreign.log') }))
    J.oldJob = job('task-old', J.now - 3600000, WS, 'completed')
    J.otherJob = job('task-other', J.now + 1000, path.join(tmp, 'ws', 'elsewhere'), 'running')
    J.runningJob = job('task-run', J.now, WS, 'running')
    reset(); codexSeat()
    assert.ok(fs.existsSync(CX_MARK), fs.readdirSync(seatsDir).join(','))
    assert.equal(R(CX_MARK).agent_id, 'cx-1')
    assert.equal(R(CX_MARK).role, 'codex:codex-rescue')
  })
  test("teardown td19: after the wrapper's SubagentStop the marker stays after the wrapper stops", () => {
    stop(WS)
    assert.ok(fs.existsSync(CX_MARK))
  })
  test('teardown td20: and records WHICH job the seat started, the newest running one for this workspace (task-run)', () => {
    assert.equal(R(CX_MARK).codexJob, J.runningJob)
  })
  test("teardown td21: and a record in another workspace's state directory is not chosen, though newer", () => {
    assert.notEqual(R(CX_MARK).codexJob, foreignJob)
  })
  test('teardown td22: and no herdr call was made', () => {
    assert.ok(!called(/./), callLines(/./).join(' | '))
  })
  test("teardown td23: with task-run completed, a second codex seat cx-2's start and stop leave the first marker, agent cx-1, still naming task-run", () => {
    setJob('completed')
    codexSeat('cx-2'); stop(WS, 'cx-2')
    assert.ok(fs.existsSync(CX_MARK), fs.readdirSync(seatsDir).join(','))
    assert.equal(R(CX_MARK).agent_id, 'cx-1')
    assert.equal(R(CX_MARK).codexJob, J.runningJob)
  })
  test('teardown td24: with task-run running again, SessionEnd removes the marker and the state directory with no herdr call', () => {
    setJob('running')
    run({ hook_event_name: 'SessionEnd' })
    assert.ok(!fs.existsSync(CX_MARK))
    assert.ok(!fs.existsSync(stateDir), fs.existsSync(stateDir) ? fs.readdirSync(stateDir).join(',') : '')
    assert.ok(!called(/./), callLines(/./).join(' | '))
  })
  const cfg = path.join(tmp, 'cfg')
  const cfgJobs = path.join(cfg, 'plugins', 'data', 'codex-openai-codex', 'state', 'doctrine-skills-0123abcd', 'jobs')
  const cfgJob = path.join(cfgJobs, 'task-cfg.json')
  test('teardown td25: the config-dir fixture puts task-cfg only under the config dir, with task-run under HOME running, this workspace, and newer', () => {
    fs.mkdirSync(cfgJobs, { recursive: true })
    fs.writeFileSync(cfgJob, JSON.stringify({ id: 'task-cfg', workspaceRoot: WS, createdAt: new Date(J.now - 1000).toISOString(), status: 'running', pid: null, logFile: path.join(cfgJobs, 'task-cfg.log') }))
    assert.ok(!fs.readdirSync(jobs).includes('task-cfg.json'))
    assert.equal(R(J.runningJob).status, 'running')
    assert.equal(R(J.runningJob).workspaceRoot, WS)
    assert.ok(Date.parse(R(J.runningJob).createdAt) > Date.parse(R(cfgJob).createdAt))
  })
  test('teardown td26: with CLAUDE_CONFIG_DIR set to that dir, the codex seat\'s stop records task-cfg, not the job under HOME', () => {
    reset(); codexSeat()
    run({ hook_event_name: 'SubagentStop', agent_id: 'cx-1', agent_type: 'codex:codex-rescue', transcript_path: CLAUDE_T, cwd: WS }, { HOME: home, CLAUDE_CONFIG_DIR: cfg })
    assert.ok(fs.existsSync(CX_MARK), '(no marker)')
    assert.equal(R(CX_MARK).codexJob, cfgJob)
  })
  const raced = async (change) => {
    reset(); codexSeat(); holdLock(stateDir)
    await runTimed({ hook_event_name: 'SubagentStop', agent_id: 'cx-1', agent_type: 'codex:codex-rescue', transcript_path: CLAUDE_T, cwd: WS },
      () => setTimeout(() => { change(); fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true }) }, 300), { HOME: home })
    return hookLog()
  }
  const stolen = { agent: 'dctr-codex-codex-rescue-1', agent_id: 'cx-NEW', role: 'codex:codex-rescue', n: 1, file: '/t/new.jsonl' }
  test("teardown td27: with the placement lock held from the codex stop's start, the marker replaced by seat cx-NEW about 300 ms later and then the lock freed, the stop leaves the cx-NEW marker with no codexJob, so it does not overwrite a marker that now belongs to a replacement seat, and logs that it is no longer this seat's", async () => {
    fs.rmSync(cfg, { recursive: true, force: true })
    const log1 = await raced(() => fs.writeFileSync(CX_MARK, JSON.stringify(stolen)))
    assert.ok(fs.existsSync(CX_MARK), '(absent)')
    assert.equal(R(CX_MARK).agent_id, 'cx-NEW')
    assert.ok(!('codexJob' in R(CX_MARK)), JSON.stringify(R(CX_MARK)))
    assert.ok(/no longer this seat's/.test(log1), lastLine(log1))
  })
  test("teardown td28: with the placement lock held from the codex stop's start, the marker removed about 300 ms later and then the lock freed, a marker removed while the stop worked is NOT recreated, and the log says it is no longer this seat's", async () => {
    const log1 = await raced(() => fs.rmSync(CX_MARK, { force: true }))
    assert.ok(!fs.existsSync(CX_MARK), JSON.stringify(readJson(CX_MARK)))
    assert.ok(/no longer this seat's/.test(log1), lastLine(log1))
  })
  test('teardown td29: a codex seat whose stop runs in a workspace with no job record loses its marker as any other seat', () => {
    reset(); codexSeat(); stop(path.join(tmp, 'ws', 'nowhere'))
    T.logged = hookLog()
    assert.ok(!fs.existsSync(CX_MARK))
  })
  test('teardown td30: and its log says no codex job record', () => {
    assert.ok(/no codex job record/.test(T.logged), lastLine(T.logged))
  })

  // ---- clause 1: liveWork (S4), run with TMPDIR set to the fixture's
  const gp = (ev) => run({ hook_event_name: ev, agent_id: 'gp-1', agent_type: 'general-purpose', transcript_path: CLAUDE_T, cwd: WS })
  const isLive = (v) => typeof v === 'string' && v.length > 0
  test('teardown td31: after a general-purpose seat\'s start, liveWork with an in-flight list naming gp-1 and with none is a non-empty string', () => {
    process.env.TMPDIR = tmp
    reset(); gp('SubagentStart')
    const during = [liveWork(SESSION, new Set(['gp-1']), WS), liveWork(SESSION, null, WS)]
    assert.ok(during.every(isLive), JSON.stringify(during))
  })
  test('teardown td32: after its stop, liveWork with an empty in-flight list and with none is null', () => {
    gp('SubagentStop')
    const afterStop = [liveWork(SESSION, new Set(), WS), liveWork(SESSION, null, WS)]
    assert.ok(afterStop.every((v) => v === null), JSON.stringify(afterStop))
  })
  test("teardown td33: a codex seat whose wrapper stopped is live work while task-run runs, with an empty in-flight list and with none", () => {
    reset(); codexSeat(); stop(WS)
    const running = [liveWork(SESSION, new Set(), WS), liveWork(SESSION, null, WS)]
    assert.ok(running.every(isLive), JSON.stringify(running))
  })
  test('teardown td34: and once task-run is completed liveWork is null both ways, though the marker stays', () => {
    try {
      setJob('completed')
      const done = [liveWork(SESSION, new Set(), WS), liveWork(SESSION, null, WS)]
      assert.ok(done.every((v) => v === null), JSON.stringify(done))
      assert.ok(fs.existsSync(CX_MARK))
    } finally { if (savedTmpdir === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = savedTmpdir }
  })

  // ---- clause 3: the codex fixtures
  test('teardown td35: without the hook, task-run is this workspace, running, and created within the last minute of the fixture time', () => {
    setJob('running')
    assert.equal(R(J.runningJob).workspaceRoot, WS)
    assert.equal(R(J.runningJob).status, 'running')
    assert.ok(Date.parse(R(J.runningJob).createdAt) >= J.now - 60000)
  })
  test('teardown td36: task-old is older than the window, and task-other is another workspace though newer than task-run', () => {
    assert.ok(Date.parse(R(J.oldJob).createdAt) < J.now - 60000)
    assert.notEqual(R(J.otherJob).workspaceRoot, WS)
    assert.ok(Date.parse(R(J.otherJob).createdAt) > Date.parse(R(J.runningJob).createdAt))
  })
  test('teardown td37: the foreign record claims this workspace, is newer than task-run, and sits in a directory not named doctrine-skills-', () => {
    assert.equal(R(foreignJob).workspaceRoot, WS)
    assert.ok(Date.parse(R(foreignJob).createdAt) > Date.parse(R(J.runningJob).createdAt))
    assert.ok(!path.basename(path.dirname(foreignJobs)).startsWith('doctrine-skills-'))
  })

  // ---- clause 1: SessionEnd moves a RUNNING gate (E8-R13)
  const gatesDir = path.join(tmp, 'dctr-gates')
  const movedFile = (sid, name) => path.join(gatesDir, `${sid}.${name}.json`)
  const gate = (agent, ids, done) => {
    const out = path.join(tmp, `${agent}.out`)
    fs.rmSync(`${out}.result`, { force: true })
    if (done) fs.writeFileSync(`${out}.result`, 'exit=0\n')
    fs.writeFileSync(path.join(seatsDir, `${agent}.json`), JSON.stringify({ agent, role: 'gate', n: 1, tabId: null, paneId: null, ...ids, file: out, label: agent }))
  }
  const launchGate = (tag, env = {}) => { try { execFileSync('node', [GATE, tag, path.join(tmp, `${tag}.out`), '--', 'true'], { timeout: 30000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: hookEnv({ CLAUDE_CODE_SESSION_ID: SESSION, ...env }) }) } catch { /* its log and the calls are what is read */ } }
  const otherSeats = path.join(tmp, 'dctr-other-session', 'seats')
  const panes = path.join(tmp, 'dctr-panes')

  test('teardown td38: SessionEnd over seat w1:s1, running side gate w1:g1, finished gate w1:g2, running tab gate w1:tg3, another session\'s gate and an interactive pane does NOT close w1:g1 and moves its marker under <session>.dctr-gate-1.json with its pane id', () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
    seat('dctr-explore-1', 'w1:s1')
    gate('dctr-gate-1', { paneId: 'w1:g1' }, false)
    gate('dctr-gate-2', { paneId: 'w1:g2' }, true)
    gate('dctr-gate-3', { paneId: 'w1:pR3', tabId: 'w1:tg3' }, false)
    fs.mkdirSync(otherSeats, { recursive: true })
    fs.writeFileSync(path.join(otherSeats, 'dctr-gate-1.json'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:o1', file: path.join(tmp, 'o1.out') }))
    fs.mkdirSync(panes, { recursive: true })
    fs.writeFileSync(path.join(panes, 'w1-pI.json'), JSON.stringify({ paneId: 'w1:pI', tee: '/t/i' }))
    run({ hook_event_name: 'SessionEnd' })
    const moved1 = readJson(movedFile(SESSION, 'dctr-gate-1'))
    assert.ok(!called(/^pane close w1:g1$/m), callLines(/close/).join(' | '))
    assert.equal(moved1?.paneId, 'w1:g1', JSON.stringify(moved1))
  })
  test('teardown td39: a running TAB gate (tab w1:tg3) is not closed either, and moves the same way', () => {
    assert.ok(!called(/^tab close w1:tg3$/m))
    assert.ok(fs.existsSync(movedFile(SESSION, 'dctr-gate-3')))
  })
  test('teardown td40: the FINISHED gate w1:g2 and the seat w1:s1 are closed, and neither moves', () => {
    assert.ok(called(/^pane close w1:g2$/m))
    assert.ok(called(/^pane close w1:s1$/m))
    assert.ok(!fs.existsSync(movedFile(SESSION, 'dctr-gate-2')))
    assert.ok(!fs.existsSync(movedFile(SESSION, 'dctr-explore-1')))
  })
  test('teardown td41: and the state directory goes, since nothing that stayed in it failed', () => {
    assert.ok(!fs.existsSync(stateDir), fs.existsSync(stateDir) ? fs.readdirSync(stateDir).join(',') : '')
  })
  test("teardown td42: another session's marker and the interactive pane's record stay, and neither w1:o1 nor w1:pI was named in a herdr call", () => {
    assert.ok(fs.existsSync(path.join(otherSeats, 'dctr-gate-1.json')))
    assert.ok(fs.existsSync(path.join(panes, 'w1-pI.json')))
    assert.ok(!called(/w1:o1|w1:pI/))
  })

  // ---- clause 1: a move that FAILS (R1-S1)
  const LONG = 'r'.repeat(250)
  const longState = path.join(tmp, `dctr-${LONG}`), longSeats = path.join(longState, 'seats')
  test("teardown td43: SessionEnd of a 250-character session id, whose moved gate name is too long to rename into, keeps the running gate's marker and the state directory (its hook.log)", () => {
    fs.rmSync(path.join(tmp, 'dctr-other-session'), { recursive: true, force: true }); fs.rmSync(panes, { recursive: true, force: true })
    fs.rmSync(gatesDir, { recursive: true, force: true }); fs.rmSync(longState, { recursive: true, force: true })
    fs.mkdirSync(longSeats, { recursive: true }); fs.writeFileSync(calls, '')
    const out = path.join(tmp, 'long-gate.out'); fs.rmSync(`${out}.result`, { force: true })
    fs.writeFileSync(path.join(longSeats, 'dctr-gate-1.json'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:gL', tabId: null, file: out }))
    fs.writeFileSync(path.join(longSeats, 'dctr-explore-1.json'), JSON.stringify({ agent: 'dctr-explore-1', agent_id: 'x', role: 'Explore', paneId: 'w1:sL', tabId: null, file: '/t/x.jsonl' }))
    run({ hook_event_name: 'SessionEnd', session_id: LONG })
    assert.ok(fs.existsSync(path.join(longSeats, 'dctr-gate-1.json')), fs.existsSync(longState) ? fs.readdirSync(longState).join(',') : 'state directory gone')
    assert.ok(fs.existsSync(path.join(longState, 'hook.log')), fs.existsSync(longState) ? fs.readdirSync(longState).join(',') : 'state directory gone')
  })
  test("teardown td44: and the running gate's pane w1:gL was not closed", () => {
    assert.ok(!called(/^pane close w1:gL$/m))
  })

  // ---- clause 1: a RESUMED session id never overwrites its earlier moved gate (R1-P1)
  test('teardown td45: SessionEnd with a running dctr-gate-1 (w1:gNEW) while <session>.dctr-gate-1.json already holds w1:gOLD leaves the moved record naming w1:gOLD before and after', () => {
    fs.rmSync(longState, { recursive: true, force: true })
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
    fs.writeFileSync(movedFile(SESSION, 'dctr-gate-1'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:gOLD', tabId: null }))
    gate('dctr-gate-1', { paneId: 'w1:gNEW' }, false); seat('dctr-explore-1', 'w1:s1')
    const before = JSON.parse(fs.readFileSync(movedFile(SESSION, 'dctr-gate-1'), 'utf8')).paneId
    run({ hook_event_name: 'SessionEnd' })
    const afterId = readJson(movedFile(SESSION, 'dctr-gate-1'))?.paneId ?? null
    assert.equal(before, 'w1:gOLD')
    assert.equal(afterId, 'w1:gOLD')
  })
  test("teardown td46: and the new gate keeps its marker, with neither w1:gNEW nor w1:gOLD closed", () => {
    assert.ok(fs.existsSync(path.join(seatsDir, 'dctr-gate-1.json')))
    assert.ok(!called(/^pane close w1:g(NEW|OLD)$/m), callLines(/close/).join(' | '))
  })

  // ---- clause 1: SessionEnd unlinks pane-less seat markers (S5, D2)
  const paneless = (agent, id) => run({ hook_event_name: 'SubagentStart', agent_id: id, agent_type: 'Explore', transcript_path: CLAUDE_T })
  test('teardown td47: two real Explore SubagentStarts (p-1, p-2) write two seat markers and call no herdr', () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
    paneless('dctr-explore-1', 'p-1'); paneless('dctr-explore-2', 'p-2')
    assert.equal(fs.readdirSync(seatsDir).filter((f) => f.endsWith('.json')).length, 2, fs.readdirSync(seatsDir).join(','))
    assert.ok(!called(/./))
  })
  test('teardown td48: SessionEnd over those two pane-less seat markers removes the state directory and calls no herdr', () => {
    run({ hook_event_name: 'SessionEnd' })
    assert.ok(!fs.existsSync(stateDir), fs.existsSync(stateDir) ? fs.readdirSync(seatsDir).join(',') : '')
    assert.ok(!called(/./), callLines(/./).join(' | '))
  })
  test('teardown td49: SessionEnd over a pane-less seat marker beside a finished gate w1:g1 whose close fails unlinks the seat marker while the gate keeps its marker and the state directory', () => {
    reset(); paneless('dctr-explore-1', 'p-1'); gate('dctr-gate-1', { paneId: 'w1:g1' }, true)
    run({ hook_event_name: 'SessionEnd' }, { DCTR_TEST_CLOSE_FAILS: 'w1:g1' })
    assert.ok(!fs.existsSync(path.join(seatsDir, 'dctr-explore-1.json')), fs.existsSync(seatsDir) ? fs.readdirSync(seatsDir).join(',') : '(no seats dir)')
    assert.ok(fs.existsSync(path.join(seatsDir, 'dctr-gate-1.json')))
    assert.ok(fs.existsSync(stateDir))
  })
  test("teardown td50: and the only herdr call was pane close w1:g1", () => {
    assert.equal(callLines(/./).length, 1, callLines(/./).join(' | '))
    assert.ok(called(/^pane close w1:g1$/m))
  })
  test('teardown td51: SessionEnd over a bare {} reservation keeps it, so the state directory stays', () => {
    reset(); fs.writeFileSync(path.join(seatsDir, 'dctr-explore-9.json'), '{}')
    run({ hook_event_name: 'SessionEnd' })
    assert.ok(fs.existsSync(path.join(seatsDir, 'dctr-explore-9.json')))
  })

  // ---- builder-2 sweep: tests with no old clause, each for a claim no old assertion pinned
  test('teardown (sweep): after Explore SubagentStarts of p-1 and p-2, the SubagentStop of p-2 removes dctr-explore-2 and leaves dctr-explore-1 naming p-1', () => {
    reset(); paneless('dctr-explore-1', 'p-1'); paneless('dctr-explore-2', 'p-2')
    run({ hook_event_name: 'SubagentStop', agent_id: 'p-2', agent_type: 'Explore', transcript_path: CLAUDE_T })
    assert.ok(!fs.existsSync(path.join(seatsDir, 'dctr-explore-2.json')), fs.readdirSync(seatsDir).join(','))
    assert.equal(readJson(path.join(seatsDir, 'dctr-explore-1.json'))?.agent_id, 'p-1')
  })
  test('teardown (sweep): in a herdr pane, a SubagentStart with agent_id f-1 and an empty agent_type and one with no agent_id each exit 0 and write no marker, logging agent_type is empty and no agent_id', () => {
    reset()
    const fork = run({ hook_event_name: 'SubagentStart', agent_id: 'f-1', agent_type: '', transcript_path: CLAUDE_T })
    const parent = run({ hook_event_name: 'SubagentStart', transcript_path: CLAUDE_T })
    const logged = hookLog()
    assert.equal(fork.code, 0, fork.out)
    assert.equal(parent.code, 0, parent.out)
    assert.deepStrictEqual(fs.readdirSync(seatsDir), [])
    assert.ok(/agent_type is empty/.test(logged), lastLine(logged))
    assert.ok(/no agent_id/.test(logged), lastLine(logged))
  })
  test('teardown (sweep): outside both hosts (HERDR_ENV empty, no HC_TERMINAL_ID), an Explore SubagentStart of o-1 exits 0, writes no marker, and logs the HERDR_ENV stand-down', () => {
    reset()
    const r = run({ hook_event_name: 'SubagentStart', agent_id: 'o-1', agent_type: 'Explore', transcript_path: CLAUDE_T }, { HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '' })
    const logged = hookLog()
    assert.equal(r.code, 0, r.out)
    assert.deepStrictEqual(fs.readdirSync(seatsDir), [])
    assert.ok(/HERDR_ENV is not 1/.test(logged), lastLine(logged))
  })

  // ---- clause 1: a moved marker that cannot be read, in the gate launcher (R1-C2)
  test("teardown td52: the gate launcher with an unparseable moved marker other.dctr-gate-7.json logs that file's path and places a tab", () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
    const broken = path.join(gatesDir, 'other.dctr-gate-7.json'); fs.writeFileSync(broken, 'not json')
    launchGate('c2')
    const logText = hookLog()
    let parses = true; try { JSON.parse(fs.readFileSync(broken, 'utf8')) } catch { parses = false }
    assert.ok(!parses)
    assert.ok(logText.includes(broken), logText.split('\n').filter((l) => /side column/.test(l)).join(' | '))
    assert.ok(called(/^tab create /m))
  })

  // ---- clause 1: SessionEnd with the lock busy, and the detached sweep (B5)
  test('teardown td53: SessionEnd over seat w1:s1 with the placement lock held by this live process boots and exits 0 in under 1500 ms from its payload', async () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
    seat('dctr-explore-1', 'w1:s1'); holdLock(stateDir)
    const r = await runTimed({ hook_event_name: 'SessionEnd' })
    assert.ok(r.booted, `booted ${r.booted}`)
    assert.equal(r.code, 0)
    assert.ok(r.took < 1500, `took ${r.took}ms`)
  })
  test('teardown td54: and closed nothing while it could not hold the lock', () => {
    assert.ok(!called(/^pane close w1:s1$/m))
  })
  test('teardown td55: once the lock is removed, the detached sweep closes w1:s1 and removes the state directory within 8 s', () => {
    fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true })
    assert.ok(waitFor(() => called(/^pane close w1:s1$/m) && !fs.existsSync(stateDir)), callLines(/close/).join(' | ') || '(no close)')
  })
  test('teardown (sweep): SessionEnd over seat w1:s1 with the placement lock held for SESSION_END_WAIT_MS plus 1200 ms after the hook exits closes nothing while it is held, and once the lock is removed the detached sweep closes w1:s1 and removes the state directory within 8 s', () => {
    reset(); seat('dctr-explore-1', 'w1:s1'); holdLock(stateDir)
    const r = run({ hook_event_name: 'SessionEnd' })
    sleepMs(SESSION_END_WAIT_MS + 1200)
    const closedEarly = called(/^pane close w1:s1$/m)
    fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true })
    assert.equal(r.code, 0, r.out)
    assert.ok(!closedEarly, callLines(/close/).join(' | '))
    assert.ok(waitFor(() => called(/^pane close w1:s1$/m) && !fs.existsSync(stateDir)), callLines(/close/).join(' | ') || '(no close)')
  })

  // ---- clause 1: a stop leaves a pre-cut marker naming a pane for SessionEnd (rt1)
  const preMarker = path.join(seatsDir, 'dctr-explore-1.json')
  test('teardown td56: the SubagentStop of agent pre-1, whose marker names pane w1:sPRE, keeps that marker, makes no herdr call, and logs that it names pane w1:sPRE', () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
    fs.writeFileSync(preMarker, JSON.stringify({ agent: 'dctr-explore-1', agent_id: 'pre-1', role: 'Explore', n: 1, tabId: null, paneId: 'w1:sPRE', file: '/t/x.jsonl', label: 'explore · 1' }))
    run({ hook_event_name: 'SubagentStop', agent_id: 'pre-1', agent_type: 'Explore', transcript_path: CLAUDE_T })
    const logged = hookLog()
    assert.ok(fs.existsSync(preMarker))
    assert.ok(!called(/./), callLines(/./).join(' | '))
    assert.ok(/names pane w1:sPRE/.test(logged), lastLine(logged))
  })
  test('teardown td57: and once stopped liveWork for cwd /w is null with no in-flight list and with an empty one', () => {
    process.env.TMPDIR = tmp
    let live
    try { live = [liveWork(SESSION, null, '/w'), liveWork(SESSION, new Set(), '/w')] } finally { if (savedTmpdir === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = savedTmpdir }
    assert.ok(live.every((v) => v === null), JSON.stringify(live))
  })
  test('teardown td58: and SessionEnd then closes pane w1:sPRE and removes the state directory', () => {
    run({ hook_event_name: 'SessionEnd' })
    assert.ok(called(/^pane close w1:sPRE$/m), callLines(/./).join(' | '))
    assert.ok(!fs.existsSync(stateDir))
  })

  // ---- clause 1: a finishing seat must not delete a replacement (F3)
  const T3 = {}
  test("teardown td59: the real Explore SubagentStart of agent-OLD writes marker dctr-explore-1 with agent_id agent-OLD", () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
    run({ hook_event_name: 'SubagentStart', agent_id: 'agent-OLD', agent_type: 'Explore', transcript_path: CLAUDE_T })
    assert.ok(fs.existsSync(preMarker))
    assert.equal(R(preMarker).agent_id, 'agent-OLD')
  })
  test('teardown td60: with the placement lock held from agent-OLD\'s stop\'s start for about 300 ms, then the marker replaced by agent-NEW and the lock freed, a marker whose agent_id has changed hands is left alone: after the stop it names agent-NEW', async () => {
    holdLock(stateDir)
    const replacement = JSON.stringify({ agent: 'dctr-explore-1', agent_id: 'agent-NEW', role: 'Explore', n: 1, file: '/t/y.jsonl' })
    let swapped = false
    await runTimed({ hook_event_name: 'SubagentStop', agent_id: 'agent-OLD', agent_type: 'Explore', transcript_path: CLAUDE_T },
      () => setTimeout(() => { fs.writeFileSync(preMarker, replacement); fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true }); swapped = true }, 300))
    const afterRec = fs.existsSync(preMarker) ? JSON.parse(fs.readFileSync(preMarker, 'utf8')) : {}
    T3.logged = hookLog()
    assert.ok(swapped)
    assert.equal(afterRec.agent_id, 'agent-NEW', JSON.stringify(afterRec))
  })
  test('teardown td61: and the stop read the old seat first: its log says the name now belongs to agent-NEW', () => {
    assert.ok(/now belongs to agent-NEW/.test(T3.logged), lastLine(T3.logged ?? ''))
  })
  test("teardown (sweep): with the placement lock held from agent-S's stop's start for about 300 ms, then its marker dctr-explore-1 overwritten with text that is not JSON and the lock freed, the stop leaves that text in place and logs that the marker could not be read", async () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
    run({ hook_event_name: 'SubagentStart', agent_id: 'agent-S', agent_type: 'Explore', transcript_path: CLAUDE_T })
    holdLock(stateDir)
    let swapped = false
    await runTimed({ hook_event_name: 'SubagentStop', agent_id: 'agent-S', agent_type: 'Explore', transcript_path: CLAUDE_T },
      () => setTimeout(() => { fs.writeFileSync(preMarker, 'not json'); fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true }); swapped = true }, 300))
    const logged = hookLog()
    assert.ok(swapped)
    assert.equal(fs.existsSync(preMarker) ? fs.readFileSync(preMarker, 'utf8') : null, 'not json')
    assert.ok(/marker could not be read; leaving it for SessionEnd/.test(logged), lastLine(logged))
  })

  // ---- clause 1: a move waits for the unowned directory's lock (B6)
  test("teardown td62: SessionEnd with the gate directory's lock held does not move running gate w1:g1, keeps its marker, and boots and exits under 1500 ms", async () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
    gate('dctr-gate-1', { paneId: 'w1:g1' }, false); holdLock(gatesDir)
    const { took, booted } = await runTimed({ hook_event_name: 'SessionEnd' })
    assert.ok(fs.existsSync(path.join(seatsDir, 'dctr-gate-1.json')))
    assert.ok(!fs.existsSync(movedFile(SESSION, 'dctr-gate-1')))
    assert.ok(booted, `booted ${booted}`)
    assert.ok(took < 1500, `took ${took}ms`)
  })
  test('teardown td63: once that lock is removed, the detached sweep moves it and removes the state directory within 8 s', () => {
    fs.rmSync(path.join(gatesDir, 'placement.lock'), { recursive: true, force: true })
    assert.ok(waitFor(() => fs.existsSync(movedFile(SESSION, 'dctr-gate-1')) && !fs.existsSync(stateDir)))
  })
  test("teardown td64: without ever closing the running gate's pane w1:g1", () => {
    assert.ok(!called(/^pane close w1:g1$/m))
  })

  // ---- clause 1: the two lock waits share one deadline (B5)
  test('teardown td65: SessionEnd with both locks held, the placement lock freed 700 ms after the payload and the gate directory\'s never, boots, frees under 800 ms, exits 0 in under 1500 ms and keeps the gate marker', async () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
    gate('dctr-gate-1', { paneId: 'w1:g1' }, false); holdLock(stateDir); holdLock(gatesDir)
    let freed = null
    const r = await runTimed({ hook_event_name: 'SessionEnd' }, () => setTimeout(() => { fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true }); freed = Date.now() }, 700))
    assert.ok(r.booted, `booted ${r.booted}`)
    assert.notEqual(freed, null)
    assert.ok(freed - r.t0 < 800, `freed at ${freed - r.t0}ms`)
    assert.equal(r.code, 0)
    assert.ok(r.took < 1500, `took ${r.took}ms`)
    assert.ok(fs.existsSync(path.join(seatsDir, 'dctr-gate-1.json')))
  })
  test('teardown td66: once the gate directory\'s lock is removed, the detached sweep it handed off to moves the gate within 8 s', () => {
    fs.rmSync(path.join(gatesDir, 'placement.lock'), { recursive: true, force: true })
    assert.ok(waitFor(() => fs.existsSync(movedFile(SESSION, 'dctr-gate-1')) && !fs.existsSync(stateDir)))
  })

  // ---- clause 1: a placement drops a moved gate only on a server-wide not-found (B3)
  const mv = (name, ids) => fs.writeFileSync(movedFile('other', name), JSON.stringify({ agent: name, role: 'gate', paneId: null, tabId: null, ...ids }))
  const has = (n) => fs.existsSync(movedFile('other', n))
  test('teardown td67: the gate launcher with moved gates in pane w9:gA (pane_not_found), w9:gB (lookup fails), w9:gC (found), tab w9:tD (tab_not_found) and tab w9:tE (lookup fails) drops gate-1 and gate-4', () => {
    reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
    mv('dctr-gate-1', { paneId: 'w9:gA' }); mv('dctr-gate-2', { paneId: 'w9:gB' }); mv('dctr-gate-3', { paneId: 'w9:gC' })
    mv('dctr-gate-4', { paneId: 'w9:pD', tabId: 'w9:tD' }); mv('dctr-gate-5', { paneId: 'w9:pE', tabId: 'w9:tE' })
    launchGate('b3a', { DCTR_TEST_GET_GONE: 'w9:gA', DCTR_TEST_GET_FAILS: 'w9:gB', DCTR_TEST_TABGET_GONE: 'w9:tD', DCTR_TEST_TABGET_FAILS: 'w9:tE' })
    assert.ok(!has('dctr-gate-1'), `gate-1 ${has('dctr-gate-1')}`)
    assert.ok(!has('dctr-gate-4'), `gate-4 ${has('dctr-gate-4')}`)
  })
  test('teardown td68: and keeps gate-2 (failed pane lookup), gate-5 (failed tab lookup) and gate-3 (found, not in this layout)', () => {
    assert.ok(has('dctr-gate-2'))
    assert.ok(has('dctr-gate-5'))
    assert.ok(has('dctr-gate-3'))
  })
  test('teardown td69: and asked tab get w9:tD and w9:tE, never pane get w9:pD or w9:pE, and closed nothing in w9', () => {
    assert.ok(called(/^tab get w9:tD$/m), callLines(/w9:/).join(' | '))
    assert.ok(called(/^tab get w9:tE$/m), callLines(/w9:/).join(' | '))
    assert.ok(!called(/^pane get w9:p[DE]$/m), callLines(/w9:/).join(' | '))
    assert.ok(!called(/^(pane|tab) close w9:/m), callLines(/w9:/).join(' | '))
  })
  test('teardown td70: a moved gate in pane w9:gF answering pane_not_found, whose record is replaced by one naming w9:gNEW during its lookup, is left naming w9:gNEW', () => {
    fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
    mv('dctr-gate-6', { paneId: 'w9:gF' })
    launchGate('b3b', { DCTR_TEST_GET_GONE: 'w9:gF', DCTR_TEST_REPLACE_ON_GET: 'w9:gF', DCTR_TEST_REPLACE_FILE: movedFile('other', 'dctr-gate-6'),
      DCTR_TEST_STEAL_RECORD: JSON.stringify({ agent: 'dctr-gate-6', role: 'gate', paneId: 'w9:gNEW', tabId: null }) })
    const afterRec = readJson(movedFile('other', 'dctr-gate-6'))
    assert.equal(afterRec?.paneId, 'w9:gNEW', JSON.stringify(afterRec))
  })

  // ---- clause 1: a lock from another pid namespace (bwrap namespaces are entered in hooks/dctr-pane.integration.test.mjs)
  const lockDir = path.join(stateDir, 'placement.lock')
  const FOREIGN_NS = 'pid:[1]'
  const own = ownPidNs()
  const plant = (ns) => {
    reset(); fs.mkdirSync(lockDir)
    if (ns !== null) fs.writeFileSync(path.join(lockDir, 'ns'), ns)
    fs.writeFileSync(path.join(lockDir, 'pid'), String(process.pid))
    const t = new Date(Date.now() - (PLACEMENT_STALE_MS * PIDLESS_STALE_FACTOR + 10000)); fs.utimesSync(lockDir, t, t)
  }
  const placed = () => fs.readdirSync(seatsDir).some((f) => f.endsWith('.json'))
  const startNs = () => run({ hook_event_name: 'SubagentStart', agent_id: 'ns1', agent_type: 'Explore', transcript_path: CLAUDE_T })
  test("teardown td71: a placement lock holding this live pid under namespace pid:[1], aged past the pid-less window, is broken by an Explore SubagentStart and the seat's marker is written", () => {
    fs.rmSync(gatesDir, { recursive: true, force: true })
    plant(FOREIGN_NS); startNs()
    assert.ok(placed(), fs.readdirSync(seatsDir).join(',') || '(no marker)')
  })
  // Where /proc/1/stat cannot be read as this namespace's own, ownPidNs() is the link and a random token, so the hook's
  // identity differs from this process's and it breaks the lock td72 plants.
  const PRIVATE_NS = typeof own === 'string' && own.includes('@unknown:') && `this process's pid namespace identity, ${own}, is private to each process here, so the hook cannot read the planted lock as its own`
  test('teardown td72: the same aged lock holding this live pid under this process\'s own namespace is kept, and no marker is written', { skip: PRIVATE_NS }, () => {
    plant(own); startNs()
    assert.ok(!placed())
    assert.ok(fs.existsSync(path.join(lockDir, 'pid')))
  })
  test('teardown td73: without the hook, the fixture pid is alive on this host and pid:[1] is not this process\'s namespace', () => {
    let live = false; try { process.kill(process.pid, 0); live = true } catch { /* not running */ }
    assert.ok(live)
    assert.notEqual(FOREIGN_NS, own, `${FOREIGN_NS} vs ${own}`)
  })

  // ---- clause 1: a moved gate in this session's layout counts against the cap (B2)
  const five = [1, 2, 3, 4, 5].map((i) => ({ agent: `dctr-explore-${i}`, paneId: `w1:s${i}`, tabId: null }))
  const layout = [{ pane_id: 'w1:p1' }, ...[1, 2, 3, 4, 5].map((i) => ({ pane_id: `w1:s${i}` })), { pane_id: 'w1:gL' }]
  const B2 = {}
  test('teardown td74: with moved gates in w1:gL (in the layout) and w9:gX (not), sideOccupants of five side seats takes the w1:gL gate and not the w9:gX one', () => {
    fs.rmSync(lockDir, { recursive: true, force: true })
    process.env.TMPDIR = tmp
    fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
    fs.writeFileSync(movedFile('other', 'dctr-gate-1'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:gL', tabId: null }))
    fs.writeFileSync(movedFile('other', 'dctr-gate-2'), JSON.stringify({ agent: 'dctr-gate-2', role: 'gate', paneId: 'w9:gX', tabId: null }))
    B2.occ = sideOccupants(five, layout) || []
    assert.ok(B2.occ.some((o) => o.paneId === 'w1:gL'), JSON.stringify(B2.occ.map((o) => o.paneId)))
    assert.ok(!B2.occ.some((o) => o.paneId === 'w9:gX'), JSON.stringify(B2.occ.map((o) => o.paneId)))
  })
  test('teardown td75: so seatPlacement beside w1:p1 is tab for those occupants and pane for the five seats alone', () => {
    assert.equal(seatPlacement(B2.occ, 'w1:p1'), 'tab')
    assert.equal(seatPlacement(five, 'w1:p1'), 'pane')
  })
  test('teardown td76: with an unparseable broken.json in the gate directory, sideOccupants of the five seats is null', () => {
    try {
      process.env.TMPDIR = tmp
      fs.writeFileSync(path.join(gatesDir, 'broken.json'), 'not json')
      assert.equal(sideOccupants(five, layout), null)
    } finally { if (savedTmpdir === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = savedTmpdir; fs.rmSync(gatesDir, { recursive: true, force: true }) }
  })

  // ---- clause 3: the fixtures, proved without the hook
  const herdrAlone = (script, env) => spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { ...process.env, ...env } })
  test('teardown td77: the unreadable-marker fixture does not parse', () => {
    reset()
    fs.writeFileSync(path.join(seatsDir, 'dctr-broken-9.json'), 'not json at all')
    let reallyBad = false
    try { JSON.parse(fs.readFileSync(path.join(seatsDir, 'dctr-broken-9.json'), 'utf8')) } catch { reallyBad = true }
    assert.ok(reallyBad)
  })
  test('teardown td78: the fake herdr with DCTR_TEST_CLOSE_FAILS w1:s2 exits 1 closing w1:s2', () => {
    const r = herdrAlone(`${shq(path.join(bin, 'herdr'))} pane close w1:s2 >/dev/null 2>&1; echo $?`, { DCTR_TEST_CLOSE_FAILS: 'w1:s2' })
    assert.equal(r.status, 0)
    assert.equal(r.stdout.trim(), '1', `exit ${r.stdout.trim()}`)
  })
  test('teardown td79: and exits 0 closing w1:s1', () => {
    const r = herdrAlone(`${shq(path.join(bin, 'herdr'))} pane close w1:s1 >/dev/null 2>&1; echo $?`, { DCTR_TEST_CLOSE_FAILS: 'w1:s2' })
    assert.equal(r.status, 0)
    assert.equal(r.stdout.trim(), '0', `exit ${r.stdout.trim()}`)
  })
  const T4 = {}
  test('teardown td80: the fake herdr with DCTR_TEST_CLOSE_GONE w1:s3 answers pane close w1:s3 with code pane_not_found on stderr', () => {
    const r = herdrAlone(`${shq(path.join(bin, 'herdr'))} pane close w1:s3 2>&1 1>/dev/null; echo "rc=$?"`, { DCTR_TEST_CLOSE_GONE: 'w1:s3' })
    assert.equal(r.status, 0)
    T4.gone = r.stdout.trim()
    assert.ok(/"code":"pane_not_found"/.test(T4.gone), T4.gone)
  })
  test('teardown td81: and exits 1, as a transport failure does', () => {
    assert.ok(/rc=1/.test(T4.gone), T4.gone)
  })
  test('teardown td82: the fake herdr with DCTR_TEST_CLOSE_GONE w1:t3 answers tab close w1:t3 with code tab_not_found', () => {
    const r = herdrAlone(`${shq(path.join(bin, 'herdr'))} tab close w1:t3 2>&1 1>/dev/null; echo "rc=$?"`, { DCTR_TEST_CLOSE_GONE: 'w1:t3' })
    assert.equal(r.status, 0)
    assert.ok(/"code":"tab_not_found"/.test(r.stdout.trim()), r.stdout)
  })
  test('teardown td83: a seats directory at mode 0500 refuses a write with EACCES', { skip: NO_REFUSAL }, () => {
    reset(); fs.chmodSync(seatsDir, 0o500)
    let reallyUnwritable = false
    try { fs.writeFileSync(path.join(seatsDir, 'probe.tmp'), 'x') } catch (e) { reallyUnwritable = e.code === 'EACCES' }
    fs.chmodSync(seatsDir, 0o700)
    assert.ok(reallyUnwritable)
  })
  test('teardown td84: the fake herdr with DCTR_TEST_GET_FAILS w1:s9 answers pane get w1:s9 with transport_error, no not_found, and rc=1', () => {
    const r = herdrAlone(`${shq(path.join(bin, 'herdr'))} pane get w1:s9 2>&1 1>/dev/null; echo "rc=$?"`, { DCTR_TEST_GET_FAILS: 'w1:s9' })
    assert.equal(r.status, 0)
    const getFail = r.stdout.trim()
    assert.ok(/transport_error/.test(getFail), getFail)
    assert.ok(!/not_found/.test(getFail), getFail)
    assert.ok(/rc=1/.test(getFail), getFail)
  })
  const T5 = {}
  test('teardown td85: the fake herdr answers tab get w9:tQ with tab_not_found and rc=1 under DCTR_TEST_TABGET_GONE, and with transport_error, no not_found and rc=1 under DCTR_TEST_TABGET_FAILS', () => {
    const tg = (env) => { const r = herdrAlone(`${shq(path.join(bin, 'herdr'))} tab get w9:tQ 2>&1 1>/dev/null; echo "rc=$?"`, env); assert.equal(r.status, 0); return r.stdout.trim() }
    const gone = tg({ DCTR_TEST_TABGET_GONE: 'w9:tQ' }), fails = tg({ DCTR_TEST_TABGET_FAILS: 'w9:tQ' })
    assert.ok(/"code":"tab_not_found"/.test(gone), gone)
    assert.ok(/rc=1/.test(gone), gone)
    assert.ok(/transport_error/.test(fails), fails)
    assert.ok(!/not_found/.test(fails), fails)
    assert.ok(/rc=1/.test(fails), fails)
  })
  test('teardown td86: the fake herdr\'s pane get w9:gP under DCTR_TEST_REPLACE_ON_GET rewrites the probe record from paneId before to after', () => {
    const lockProbe = path.join(tmp, 'lockprobe'); holdLock(lockProbe)
    T5.live = false; try { process.kill(Number(fs.readFileSync(path.join(lockProbe, 'placement.lock', 'pid'), 'utf8')), 0); T5.live = true } catch { /* dead */ }
    const probe = path.join(tmp, 'replace-probe.json'); fs.writeFileSync(probe, '{"paneId":"before"}')
    const r = herdrAlone(`${shq(path.join(bin, 'herdr'))} pane get w9:gP >/dev/null 2>&1 || true`, { DCTR_TEST_REPLACE_ON_GET: 'w9:gP', DCTR_TEST_REPLACE_FILE: probe, DCTR_TEST_STEAL_RECORD: '{"paneId":"after"}' })
    assert.equal(r.status, 0)
    assert.equal(JSON.parse(fs.readFileSync(probe, 'utf8')).paneId, 'after')
  })
  test('teardown td87: the held-lock fixture names a pid that is alive', () => {
    assert.ok(T5.live)
  })
  test('teardown td88: the running gate fixture dctr-gate-8 has no result file and the finished dctr-gate-9 has one, at the paths their records name', () => {
    gate('dctr-gate-8', { paneId: 'w1:g8' }, false); gate('dctr-gate-9', { paneId: 'w1:g9' }, true)
    const recordOf = (a) => JSON.parse(fs.readFileSync(path.join(seatsDir, `${a}.json`), 'utf8')).file
    assert.ok(!fs.existsSync(`${recordOf('dctr-gate-8')}.result`), recordOf('dctr-gate-8'))
    assert.ok(fs.existsSync(`${recordOf('dctr-gate-9')}.result`), recordOf('dctr-gate-9'))
  })
  test('teardown td89: a rename into <250 r>.dctr-gate-1.json fails with ENAMETOOLONG', () => {
    const longDest = path.join(tmp, `${'r'.repeat(250)}.dctr-gate-1.json`), longSrc = path.join(tmp, 'long-src.json')
    fs.writeFileSync(longSrc, '{}')
    let longCode = null; try { fs.renameSync(longSrc, longDest) } catch (e) { longCode = e.code }
    assert.equal(longCode, 'ENAMETOOLONG')
  })
})
