// node:test suite for tools/lane-drive.mjs, the lane drive, spawned as a process with a stub `dctr` first on PATH: a node
// script that logs each call (its argv and DCTR_RUN) and, playing the lane, answers `send send <role> <text>` by writing
// <run>/inbox/<n>-<role>-report.md holding the nonce the text names, unless its mode file says otherwise ('silent'
// writes nothing, 'decoys' writes another role's report holding the nonce and this role's without it, 'fail:<word>'
// exits 5 on the call whose third word is <word>). No real dctr, herdr or session is reached. A title names the case,
// the stub's mode, and the answer asserted: the drive's exit code, the calls the stub logged, and what the drive printed
// or left under the run. Titles starting "clause 3" prove the stub without the drive. Files go under a temp directory
// this file makes and removes. Every module-scope table, emptied, trips a test.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const DRIVE = path.join(import.meta.dirname, 'lane-drive.mjs')
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lane-drive-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
const LOG = path.join(tmp, 'dctr.log'), MODE = path.join(tmp, 'mode')
fs.writeFileSync(path.join(bin, 'dctr'), `#!${process.execPath}
const fs = require('fs'), path = require('path'), a = process.argv.slice(2), run = process.env.DCTR_RUN
fs.appendFileSync(${JSON.stringify(LOG)}, JSON.stringify({ argv: a, run }) + '\\n')
const mode = fs.existsSync(${JSON.stringify(MODE)}) ? fs.readFileSync(${JSON.stringify(MODE)}, 'utf8') : ''
if (mode === 'fail:' + a[2]) process.exit(5)
if (a[0] === 'send' && a[1] === 'send' && mode !== 'silent') {
  const nonce = /'([^']*)'/.exec(a[3])[1], inbox = path.join(run, 'inbox')
  fs.mkdirSync(inbox, { recursive: true })
  if (mode === 'decoys') { fs.writeFileSync(path.join(inbox, '1-other-report.md'), nonce); fs.writeFileSync(path.join(inbox, '2-' + a[2] + '-report.md'), 'no nonce') }
  else fs.writeFileSync(path.join(inbox, '1.99-' + a[2] + '-report.md'), 'done ' + nonce + '\\n')
}
`, { mode: 0o755 })

const OPTS = ['--repo', '/r', '--base', 'main', '--handoff', '/h/h.md']
let n = 0
/** A fresh run dir and log, the stub in `mode`, and the drive spawned with `args`. */
function drive(args, mode = '') {
  const run = path.join(tmp, `run${++n}`); fs.mkdirSync(run)
  fs.writeFileSync(LOG, ''); fs.writeFileSync(MODE, mode)
  const r = spawnSync(process.execPath, [DRIVE, ...args.map((a) => (a === '<run>' ? run : a))], { encoding: 'utf8', timeout: 20000, killSignal: 'SIGKILL', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } })
  const calls = fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  return { code: r.status, out: r.stdout, err: r.stderr, calls, run }
}
const TEXT = "Run this one command and nothing else: dctr send report report 'N-1'"

// Each refusal: the arguments, and what its usage line names.
const REFUSALS = {
  'no arguments': [[], /three arguments/],
  'two arguments': [['<run>', 'a', ...OPTS], /three arguments/],
  'no --repo': [['<run>', 'a', 'N-1', '--base', 'main', '--handoff', '/h/h.md'], /--repo is required/],
  'no --base': [['<run>', 'a', 'N-1', '--repo', '/r', '--handoff', '/h/h.md'], /--base is required/],
  'no --handoff': [['<run>', 'a', 'N-1', '--repo', '/r', '--base', 'main'], /--handoff is required/],
  '--handoff with no value': [['<run>', 'a', 'N-1', '--repo', '/r', '--base', 'main', '--handoff'], /takes a value/],
  'an unknown option': [['<run>', 'a', 'N-1', ...OPTS, '--force', 'x'], /unknown option --force/],
  'the role merge': [['<run>', 'merge', 'N-1', ...OPTS], /not a lane name/],
  'a role with upper case': [['<run>', 'A', 'N-1', ...OPTS], /not a lane name/],
  'a nonce holding a quote': [['<run>', 'a', "N'1", ...OPTS], /the nonce/],
  'a timeout that is not a number': [['<run>', 'a', 'N-1', ...OPTS, '--timeout', 'soon'], /--timeout soon/],
}
test('REFUSALS holds eleven cases', () => assert.equal(Object.keys(REFUSALS).length, 11))
for (const [name, [args, why]] of Object.entries(REFUSALS)) {
  test(`refusal, ${name}: exit 2, a usage line naming why, and no dctr call`, () => {
    const r = drive(args)
    assert.equal(r.code, 2, r.err)
    assert.match(r.err, why)
    assert.match(r.err, /usage: node tools\/lane-drive\.mjs <run> <role> <nonce> --repo <repo> --base <base> --handoff <handoff>/)
    assert.deepStrictEqual(r.calls, [])
  })
}

test('the known-good drive, stub writing the report: exit 0, four calls in order with DCTR_RUN the run, each step and exit 0 printed, the report named, and nothing under the run but the stub\'s report', () => {
  const r = drive(['<run>', 'a', 'N-1', ...OPTS])
  assert.equal(r.code, 0, r.out + r.err)
  assert.deepStrictEqual(r.calls, [
    { argv: ['lanewatch', 'start'], run: r.run },
    { argv: ['lane', 'create', 'merge', '/r', 'main', '/h/h.md'], run: r.run },
    { argv: ['lane', 'create', 'a', '/r', 'main', '/h/h.md'], run: r.run },
    { argv: ['send', 'send', 'a', TEXT], run: r.run },
  ])
  for (const i of [1, 2, 3, 4]) assert.match(r.out, new RegExp(`lane-drive: step ${i}: dctr .*\\nlane-drive: step ${i}: exit 0\\n`))
  assert.match(r.out, /lane-drive: report: .*1\.99-a-report\.md\n/)
  assert.deepStrictEqual(fs.readdirSync(r.run, { recursive: true }).sort(), ['inbox', 'inbox/1.99-a-report.md'])
})

test('a step that fails, stub exiting 5 on lane create merge: exit 1, two calls, exit 5 printed, and no later step', () => {
  const r = drive(['<run>', 'a', 'N-1', ...OPTS], 'fail:merge')
  assert.equal(r.code, 1, r.out + r.err)
  assert.deepStrictEqual(r.calls.map((c) => c.argv.slice(0, 3)), [['lanewatch', 'start'], ['lane', 'create', 'merge']])
  assert.match(r.out, /lane-drive: step 2: exit 5\n/)
  assert.doesNotMatch(r.out, /step 3/)
})

test('the wait, stub writing nothing, --timeout 300: exit 3 naming the role and nonce, after all four calls', () => {
  const r = drive(['<run>', 'a', 'N-1', ...OPTS, '--timeout', '300'], 'silent')
  assert.equal(r.code, 3, r.out + r.err)
  assert.equal(r.calls.length, 4)
  assert.match(r.out, /no a report holding N-1 within 300 ms/)
})

test('the wait, stub writing another role\'s report holding the nonce and this role\'s without it, --timeout 300: exit 3', () => {
  const r = drive(['<run>', 'a', 'N-1', ...OPTS, '--timeout', '300'], 'decoys')
  assert.equal(r.code, 3, r.out + r.err)
  assert.deepStrictEqual(fs.readdirSync(path.join(r.run, 'inbox')).sort(), ['1-other-report.md', '2-a-report.md'])
})

test('clause 3: without the drive, the stub sent the text writes <run>/inbox/1.99-a-report.md holding N-1, and in mode silent writes nothing', () => {
  const run = path.join(tmp, 'proof'); fs.mkdirSync(run)
  fs.writeFileSync(MODE, '')
  spawnSync(path.join(bin, 'dctr'), ['send', 'send', 'a', TEXT], { env: { ...process.env, DCTR_RUN: run }, timeout: 10000 })
  assert.match(fs.readFileSync(path.join(run, 'inbox', '1.99-a-report.md'), 'utf8'), /N-1/)
  const quiet = path.join(tmp, 'proof2'); fs.mkdirSync(quiet)
  fs.writeFileSync(MODE, 'silent')
  spawnSync(path.join(bin, 'dctr'), ['send', 'send', 'a', TEXT], { env: { ...process.env, DCTR_RUN: quiet }, timeout: 10000 })
  assert.ok(!fs.existsSync(path.join(quiet, 'inbox')))
})
