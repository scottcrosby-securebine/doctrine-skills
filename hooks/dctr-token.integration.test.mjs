// node:test suite driving hooks/dctr-token.mjs as a process, with a recording herdr first on PATH that logs each call's
// argv and exits with DCTR_FAKE_HERDR_EXIT (0 when unset). It holds, in hooks/dctr-seat.selftest.mjs's order, the token
// clauses e20-unit-seat ported from that selftest into hooks/dctr-seat.integration.test.mjs: 1bd, 2 (T-token), 1be,
// 1bf, 3y, 1hc4 and 3x, of which 3y and 3x check this file's fixtures without the script; two tests of its own, herdr
// with no pane and a contained session outside herdr and in herdr-core, sit between 1hc4 and 3x. Every run is given clean(),
// this process's environment with every name beginning HERDR_, HC_, DCTR_ or CODEX_ removed, and TERM_PROGRAM,
// CLAUDE_CODE_SESSION_ID, CLAUDE_CONFIG_DIR and NODE_TEST_CONTEXT, then HERDR_ENV, HERDR_WORKSPACE_ID, HERDR_PANE_ID,
// HC_TERMINAL_ID, TERM_PROGRAM, DCTR_VIEW_REQUEST_DIR and DCTR_FAKE_HERDR_EXIT set empty, then the case's own variables.
// The decisions the script imports are tested in process in hooks/dctr-token.test.mjs. Titles name the inputs their
// test runs and the outcome it asserts for them, nothing beyond those inputs.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { TOKEN_TTL_MS, shq } from './dctr-naming.mjs'

/** A module-scope list, failing when the list is emptied. */
const list = (a) => { assert.ok(a.length > 0, 'the fixture list is empty'); return a }

/** This process's environment without the names beginning HERDR_, HC_, DCTR_ or CODEX_ and the four named below, so no run inherits the herdr it runs in. */
const clean = () => {
  const env = { ...process.env }
  for (const k of Object.keys(env)) {
    if (/^(HERDR_|HC_|DCTR_|CODEX_)/.test(k) || ['TERM_PROGRAM', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CONFIG_DIR', 'NODE_TEST_CONTEXT'].includes(k)) delete env[k]
  }
  return env
}

const SESSION_PANE = 'w4Z:p1'
const TTL = String(TOKEN_TTL_MS)
/** [the dctr-token argv, the argv herdr must get]; the argv columns of clause 1bc's rows in hooks/dctr-token.test.mjs. */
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

const TOKEN_SCRIPT = path.join(import.meta.dirname, 'dctr-token.mjs')
// The bin directory goes first on PATH, where a colon would split it, so the resolved temp root is checked first.
const TMP_ROOT = path.resolve(os.tmpdir())
assert.ok(!TMP_ROOT.includes(':'), `os.tmpdir() resolved, ${JSON.stringify(TMP_ROOT)}, holds a colon, which would split this file's PATH entries`)
const tokenTmp = path.resolve(fs.mkdtempSync(path.join(TMP_ROOT, 'dctr-token-')))
after(() => fs.rmSync(tokenTmp, { recursive: true, force: true }))
const tokenBin = path.join(tokenTmp, 'bin'); fs.mkdirSync(tokenBin)
const herdrLog = path.join(tokenTmp, 'herdr-calls')
fs.writeFileSync(path.join(tokenBin, 'herdr'),
  `#!/bin/sh\nprintf '%s\\n' "$@" >> ${shq(herdrLog)}\nprintf '%s\\n' '--END--' >> ${shq(herdrLog)}\nexit "\${DCTR_FAKE_HERDR_EXIT:-0}"\n`)
fs.chmodSync(path.join(tokenBin, 'herdr'), 0o755)
const PATHED = () => ({ ...clean(), PATH: `${tokenBin}:${process.env.PATH}` })

// Fixture proof, run before any test: herdr by bare name on the runs' PATH is the recorder, answering within 10 s and logging --version.
{
  const r = spawnSync('herdr', ['--version'], { env: PATHED(), encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL' })
  let logged = ''; try { logged = fs.readFileSync(herdrLog, 'utf8') } catch { /* nothing logged */ }
  fs.rmSync(herdrLog, { force: true })
  assert.equal(r.status, 0, `herdr on the runs' PATH did not answer as the recorder: ${r.error?.code ?? `exit ${r.status}`}`)
  assert.ok(logged.includes('--version'), 'herdr on the runs\' PATH exited 0 without logging, so it is not the recorder')
}

const IN_HERDR = { HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w4W', HERDR_PANE_ID: SESSION_PANE }
const runToken = (args, env = {}) => {
  fs.rmSync(herdrLog, { force: true })
  const r = spawnSync('node', [TOKEN_SCRIPT, ...args], {
    encoding: 'utf8',
    env: { ...PATHED(), HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', HC_TERMINAL_ID: '', TERM_PROGRAM: '', DCTR_VIEW_REQUEST_DIR: '', DCTR_FAKE_HERDR_EXIT: '', ...env },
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

test('inside herdr with a workspace and no pane, dctr-token 3 1 4 exits 0 standing down naming HERDR_PANE_ID, with no herdr call', () => {
  const noPane = runToken(['3', '1', '4'], { HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w4W' })
  assert.equal(noPane.code, 0)
  assert.ok(/standing down — no HERDR_PANE_ID in the environment/.test(noPane.out), noPane.out)
  assert.equal(noPane.calls.length, 0)
})

test('contained with every herdr variable empty, and contained in herdr-core with the leaked HERDR_*, dctr-token 3 1 4 exits 0 standing down as a contained session, with no herdr call', () => {
  for (const env of [{ DCTR_VIEW_REQUEST_DIR: tokenTmp }, { ...CORE_LEAKED, DCTR_VIEW_REQUEST_DIR: tokenTmp }]) {
    const r = runToken(['3', '1', '4'], env)
    assert.equal(r.code, 0, JSON.stringify(env))
    assert.ok(/standing down — contained session/.test(r.out), r.out)
    assert.equal(r.calls.length, 0, JSON.stringify(env))
  }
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
