// node:test suite driving hooks/dctr-notify.mjs, the orchestrator's pause notification on Codex, as the Codex
// reference names it: one `node hooks/dctr-notify.mjs <phase> <reason...>` process per case, with a `herdr` shim first
// on PATH that logs each call's argv as one JSON array and exits with $SHIM_EXIT when it is set. The unit's one
// imported decision, skipReason, is tested in process in hooks/dctr-notify.test.mjs on the shapes here that reach its
// call (the ones with DCTR_VIEW_REQUEST_DIR unset). Each case's
// environment is this process's own with the variables below cleared, so an inherited herdr, herdr-core or containment
// variable never decides a case. Titles name the inputs their test runs and the outcome it asserts for them, nothing
// beyond those inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

// The shim's dir goes on PATH, where a ':' would split it and let the installed herdr answer instead: the reason a temp
// dir holding one is refused, or null.
const tempDirRefusal = (dir) => (dir.includes(path.delimiter) ? `the temp dir ${dir} holds '${path.delimiter}', which would split it on PATH` : null)
// The herdr log's text as one argv array per record. Each record ends in '\n', so the text after the last one is the
// empty string and nothing else; any line, blank ones included, that does not parse is thrown, never read as no call.
const readCalls = (text) => {
  const lines = text.split('\n')
  if (lines.pop() !== '') throw new Error(`herdr.log does not end in a newline: ${JSON.stringify(text)}`)
  return lines.map((l) => JSON.parse(l))
}

// The herdr shim's source, logging each call's argv to the file `log` names: import() and no require, so it runs
// whether Node loads it as CommonJS or, under a "type": "module" package above it, as an ES module.
const shimSource = (log) => `#!/usr/bin/env node
import('node:fs').then((fs) => {
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n')
  if (process.env.SHIM_EXIT) { process.stderr.write('herdr: refused by the shim'); process.exit(Number(process.env.SHIM_EXIT)) }
})
`

// The argv arrays the log at `file` holds: none when there is no file; an unreadable one is thrown.
const logCalls = (file) => {
  let text
  try { text = fs.readFileSync(file, 'utf8') } catch (e) { if (e.code === 'ENOENT') return []; throw e }
  return readCalls(text)
}
// Writes the herdr shim, with the given mode, in a bin folder under `dir`, logging to dir/herdr.log, and returns
// { bin, log, PATH } with PATH the given env's PATH behind that bin. It throws unless the first herdr on that PATH is
// the shim and the shim answers, each probe logging exactly its call: first run by its own path, which searches
// nothing, so a present but unrunnable shim (a noexec temp dir, a module type it cannot load) never hands the call to
// another herdr, then through PATH, as the unit will.
const makeShim = (dir, env, mode) => {
  const bin = path.join(dir, 'bin'), log = path.join(dir, 'herdr.log'), shim = path.join(bin, 'herdr')
  fs.mkdirSync(bin)
  fs.writeFileSync(shim, shimSource(log))
  fs.chmodSync(shim, mode)
  const PATH = `${bin}${path.delimiter}${env.PATH}`
  const found = PATH.split(path.delimiter).find((d) => d && fs.existsSync(path.join(d, 'herdr')))
  if (found !== bin) throw new Error(`the first herdr on the cases' PATH is in ${found}, not the shim's dir ${bin}`)
  for (const [file, arg] of [[shim, 'load-probe-direct'], ['herdr', 'load-probe']]) {
    fs.rmSync(log, { force: true })
    const r = spawnSync(file, [arg], { env: { ...env, PATH }, encoding: 'utf8' })
    let logged = null
    try { logged = logCalls(log) } catch { /* refused below */ }
    if (r.error || r.status !== 0 || JSON.stringify(logged) !== JSON.stringify([[arg]])) throw new Error(`the herdr shim did not answer as ${file}: ${r.error?.message ?? `exit ${r.status}`}, log ${JSON.stringify(logged)}`)
  }
  fs.rmSync(log, { force: true })
  return { bin, log, PATH }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-notify-int-'))
// Removed on every ordinary exit, a throw while loading included, which a node:test after() hook can miss; a SIGKILL
// leaves it.
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
const refused = tempDirRefusal(tmp)
if (refused) throw new Error(refused)
const cmd = path.join(import.meta.dirname, 'dctr-notify.mjs')
const CLEARED = ['HERDR_ENV', 'HERDR_WORKSPACE_ID', 'HERDR_PANE_ID', 'DCTR_VIEW_REQUEST_DIR', 'SHIM_EXIT', 'HC_TERMINAL_ID', 'TERM_PROGRAM']
const outer = { ...process.env }
for (const k of CLEARED) delete outer[k]
const { bin, log, PATH } = makeShim(tmp, outer, 0o755)
const base = { ...outer, PATH }
const calls = () => logCalls(log)
const inHerdr = { ...base, HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'wFX', HERDR_PANE_ID: 'wFX:p3' }
// A child that failed to start or was killed is thrown, never read as an outcome.
const run = (args, env) => {
  fs.rmSync(log, { force: true })
  const r = spawnSync('node', [cmd, ...args], { env, encoding: 'utf8' })
  if (r.error) throw r.error
  if (r.signal) throw new Error(`dctr-notify.mjs was killed by ${r.signal}`)
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, calls: calls() }
}

const PHASE = 'e10-fixture', REASON = 'round alarm fired, ruling needed'
const BLOCKED = 'phase Blocked: Blocked. Q2 open: which host runs the drive?'
const title = (reason) => `${PHASE}: doctrine auto-cycle paused, ${reason}`

test('in a herdr pane: exit 0, prints the line dctr-notify: shown "<title>", and exactly one herdr call, notification show with the title "<phase>: doctrine auto-cycle paused, <reason>" and --sound request, no --body', () => {
  const r = run([PHASE, REASON], inHerdr)
  assert.equal(r.status, 0)
  assert.equal(r.stdout, `dctr-notify: shown "${title(REASON)}"\n`)
  assert.deepEqual(r.calls, [['notification', 'show', title(REASON), '--sound', 'request']])
  assert.ok(!r.calls[0].includes('--body'))
})

test('in a herdr pane: a reason given as several words and as one argument, colons included, each exit 0 and reach the title whole and the same', () => {
  const split = run([PHASE, ...BLOCKED.split(' ')], inHerdr)
  const quoted = run([PHASE, BLOCKED], inHerdr)
  assert.equal(split.status, 0)
  assert.equal(quoted.status, 0)
  assert.equal(split.calls.length, 1)
  assert.equal(quoted.calls.length, 1)
  assert.equal(split.calls[0][2], title(BLOCKED))
  assert.equal(quoted.calls[0][2], split.calls[0][2])
})

test('in a herdr pane with herdr exiting 3 after writing "herdr: refused by the shim" to stderr: exit 1 after one herdr call, printing "dctr-notify: herdr refused — herdr: refused by the shim"', () => {
  const r = run([PHASE, REASON], { ...inHerdr, SHIM_EXIT: '3' })
  assert.equal(r.status, 1)
  assert.equal(r.calls.length, 1)
  assert.equal(r.stdout, 'dctr-notify: herdr refused — herdr: refused by the shim\n')
})

// Each stand-down's environment and the reason the unit prints for it.
const standDowns = {
  'contained (DCTR_VIEW_REQUEST_DIR set in a herdr pane)': [{ ...inHerdr, DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'requests') }, 'contained session (DCTR_VIEW_REQUEST_DIR is set), which reaches nothing on the host'],
  'no HERDR_ENV': [{ ...inHerdr, HERDR_ENV: undefined }, 'not running inside a herdr pane (HERDR_ENV is not 1)'],
  'no HERDR_WORKSPACE_ID': [{ ...inHerdr, HERDR_WORKSPACE_ID: undefined }, 'no HERDR_WORKSPACE_ID in the environment'],
  'no HERDR_PANE_ID': [{ ...inHerdr, HERDR_PANE_ID: undefined }, 'no HERDR_PANE_ID in the environment'],
  'herdr-core (HC_TERMINAL_ID set beside the herdr pane variables, no TERM_PROGRAM)': [{ ...inHerdr, HC_TERMINAL_ID: 't1' }, 'running in herdr-core (HC_TERMINAL_ID set, and not a herdr TUI pane: TERM_PROGRAM=herdr with HERDR_ENV=1), where any HERDR_* variables came from the herdr pane that started its core'],
}
const clean = (e) => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined))
for (const [name, [env, why]] of Object.entries(standDowns)) {
  test(`${name}: exit 0, prints the one line "dctr-notify: standing down — <its reason>", zero herdr calls`, () => {
    const r = run([PHASE, REASON], clean(env))
    assert.equal(r.status, 0)
    assert.equal(r.stdout, `dctr-notify: standing down — ${why}\n`)
    assert.deepEqual(r.calls, [])
  })
}

test('contained with no HERDR_ENV: exit 0, prints the containment reason, not the HERDR_ENV one, zero herdr calls', () => {
  const r = run([PHASE, REASON], clean({ ...inHerdr, HERDR_ENV: undefined, DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'requests') }))
  assert.equal(r.status, 0)
  assert.equal(r.stdout, `dctr-notify: standing down — ${standDowns['contained (DCTR_VIEW_REQUEST_DIR set in a herdr pane)'][1]}\n`)
  assert.deepEqual(r.calls, [])
})

for (const [name, args] of Object.entries({ 'no arguments': [], 'a phase and no reason': [PHASE], 'an empty reason': [PHASE, ''], 'an empty phase': ['', REASON] })) {
  test(`in a herdr pane with ${name}: exit 2, the usage line on stderr, zero herdr calls`, () => {
    const r = run(args, inHerdr)
    assert.equal(r.status, 2)
    assert.equal(r.stderr, 'usage: node dctr-notify.mjs <phase> <reason...>\n')
    assert.deepEqual(r.calls, [])
  })
}

test('fixture: the herdr shim, the herdr the cases\' PATH resolves, logs one call\'s argv as one parsed record, ["probe","a b"]', () => {
  fs.rmSync(log, { force: true })
  const r = spawnSync('herdr', ['probe', 'a b'], { env: base })
  if (r.error) throw r.error
  assert.deepEqual(calls(), [['probe', 'a b']])
})

test('fixture: each of the five stand-down rows differs from the in-pane environment in exactly the one variable its name gives', () => {
  const differ = (e) => [...new Set([...Object.keys(inHerdr), ...Object.keys(e)])].filter((k) => e[k] !== inHerdr[k])
  assert.deepEqual(Object.values(standDowns).map(([e]) => differ(e)), [['DCTR_VIEW_REQUEST_DIR'], ['HERDR_ENV'], ['HERDR_WORKSPACE_ID'], ['HERDR_PANE_ID'], ['HC_TERMINAL_ID']])
  assert.equal(inHerdr.TERM_PROGRAM, undefined)
})

test('fixture: the temp-dir guard passes /x/t x (a space) and refuses /x/t:x naming the \':\'', () => {
  assert.equal(tempDirRefusal('/x/t x'), null)
  assert.equal(tempDirRefusal('/x/t:x'), "the temp dir /x/t:x holds ':', which would split it on PATH")
})

test('fixture: the log reader returns one argv per newline-ended record, [] for the empty text, and throws on "\\n", on a complete record before a truncated one, and on text with no final newline', () => {
  assert.deepEqual(readCalls('["a","b c"]\n["d"]\n'), [['a', 'b c'], ['d']])
  assert.deepEqual(readCalls(''), [])
  assert.throws(() => readCalls('\n'), SyntaxError)
  assert.throws(() => readCalls('["probe","a b"]\n[\n'), SyntaxError)
  assert.throws(() => readCalls('["probe"]'), /does not end in a newline/)
})

test('fixture: the shim written under a "type": "module" package and run by its path logs its argv ["esm","a b"] and exits 0', () => {
  const dir = path.join(tmp, 'esm'), esmLog = path.join(dir, 'herdr.log'), file = path.join(dir, 'herdr')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}\n')
  fs.writeFileSync(file, shimSource(esmLog))
  fs.chmodSync(file, 0o755)
  const r = spawnSync(file, ['esm', 'a b'], { env: base, encoding: 'utf8' })
  if (r.error) throw r.error
  assert.equal(r.status, 0)
  assert.deepEqual(readCalls(fs.readFileSync(esmLog, 'utf8')), [['esm', 'a b']])
})

test('fixture: a shim written with mode 644 makes makeShim throw "did not answer as <its path>", and a recording herdr placed after it on PATH is run zero times', () => {
  const later = path.join(tmp, 'later'), laterLog = path.join(later, 'herdr.log'), dir = path.join(tmp, 'nonexec')
  fs.mkdirSync(later)
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(later, 'herdr'), shimSource(laterLog))
  fs.chmodSync(path.join(later, 'herdr'), 0o755)
  const env = { ...outer, PATH: `${later}${path.delimiter}${outer.PATH}` }
  assert.throws(() => makeShim(dir, env, 0o644), { message: new RegExp(`^the herdr shim did not answer as ${path.join(dir, 'bin', 'herdr').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:`) })
  assert.deepEqual(logCalls(laterLog), [])
})

test('fixture: this file run with TMPDIR set to an existing dir holding \':\' exits non-zero naming the \':\', and leaves no dctr-notify-int- dir in it', () => {
  const colon = path.join(tmp, 'c:2')
  fs.mkdirSync(colon)
  const r = spawnSync(process.execPath, [import.meta.filename], { env: { ...outer, TMPDIR: colon }, encoding: 'utf8' })
  if (r.error) throw r.error
  assert.equal(r.signal, null)
  assert.ok(Number.isInteger(r.status) && r.status > 0, `exit status ${r.status}`)
  assert.match(r.stderr, /holds ':', which would split it on PATH/)
  assert.deepEqual(fs.readdirSync(colon).filter((d) => d.startsWith('dctr-notify-int-')), [])
})
