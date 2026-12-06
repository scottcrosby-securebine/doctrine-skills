// node:test suite spawning hooks/dctr-promptgate.mjs as the UserPromptSubmit hook runs it: `node <script>` with a payload
// on stdin, an environment holding no herdr or herdr-core variable, TMPDIR at one temp directory this file makes under
// os.tmpdir() and removes, and a tripwire `herdr`, a sh script that runs touch, first on PATH; where the temp
// directory's path holds the PATH delimiter it cannot be first, and a fixture proof fails the run. Some cases run the script from the real hooks/ folder,
// others from a copy of the script alone in a folder of its own, where every import past node's own modules fails.
// Every child runs under a 30 s timeout. Every module-scope table, emptied, trips a test. Each title names the inputs
// its test runs and the outcome it asserts for them.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { RESUME_MARK } from './dctr-promptgate.mjs'

const HERE = import.meta.dirname
const SCRIPT = path.join(HERE, 'dctr-promptgate.mjs')
const list = (t) => { assert.ok(t.length > 0, 'the fixture table is empty'); return t }
const escaped = (v) => JSON.stringify(v).replaceAll('(typed by doctrine', '\\u0028typed by doctrine')
const block = (why) => JSON.stringify({ decision: 'block', reason: `doctrine auto-cycle: not sent, ${why}` })

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-promptgate-int-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const bin = path.join(tmp, 'bin'), tripwire = path.join(tmp, 'herdr-was-called')
fs.mkdirSync(bin)
// The path in single quotes, each ' closed, escaped and reopened, so the shell expands nothing in it.
fs.writeFileSync(path.join(bin, 'herdr'), `#!/bin/sh\ntouch '${tripwire.replaceAll("'", "'\\''")}' || exit 1\nexit 0\n`, { mode: 0o755 })
const lone = path.join(tmp, 'lone')
fs.mkdirSync(lone)
fs.copyFileSync(SCRIPT, path.join(lone, 'dctr-promptgate.mjs'))
const LONE = path.join(lone, 'dctr-promptgate.mjs')
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(HERDR_|HC_)/.test(k) && k !== 'TERM_PROGRAM'))
Object.assign(ENV, { TMPDIR: tmp, PATH: `${bin}${path.delimiter}${process.env.PATH}` })

const run = (script, input) => {
  const r = spawnSync(process.execPath, [script], { input, env: ENV, encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL' })
  return { status: r.status, stdout: r.stdout, stderr: r.stderr }
}

const UNMARKED = [
  ['the empty input', ''],
  ['a walkable payload with a string prompt and no marker', JSON.stringify({ prompt: 'hello', session_id: 's1' })],
  ['text that is not JSON', '{not json'],
]

test('the script from hooks/ on the empty input, a walkable payload with a string prompt and no marker anywhere, and unmarked text that is not JSON exits 0 printing nothing, and calls no herdr', () => {
  for (const [name, input] of list(UNMARKED)) assert.deepEqual(run(SCRIPT, input), { status: 0, stdout: '', stderr: '' }, name)
  assert.equal(fs.existsSync(tripwire), false)
})

test('the script copied alone on the empty input, a walkable payload with a string prompt and no marker anywhere, and unmarked text that is not JSON exits 0 printing nothing', () => {
  for (const [name, input] of list(UNMARKED)) assert.deepEqual(run(LONE, input), { status: 0, stdout: '', stderr: '' }, name)
})

test('the script from hooks/ on a marked string prompt with no herdr variables exits 0 printing the no-pane block, and calls no herdr', () => {
  assert.deepEqual(run(SCRIPT, JSON.stringify({ prompt: RESUME_MARK, session_id: 's1' })), { status: 0, stdout: block('this session has no herdr pane'), stderr: '' })
  assert.equal(fs.existsSync(tripwire), false)
})

test('the script from hooks/ on a string prompt holding the marker JSON-escaped, with no herdr variables, exits 0 printing the no-pane block', () => {
  assert.deepEqual(run(SCRIPT, escaped({ prompt: RESUME_MARK, session_id: 's1' })), { status: 0, stdout: block('this session has no herdr pane'), stderr: '' })
})

test('the script copied alone on a marked string prompt exits 0 printing one JSON block line saying the gate could not check this line', () => {
  const r = run(LONE, JSON.stringify({ prompt: RESUME_MARK, session_id: 's1' }))
  assert.equal(r.status, 0)
  assert.equal(r.stderr, '')
  const out = JSON.parse(r.stdout)
  assert.deepEqual(Object.keys(out), ['decision', 'reason'])
  assert.equal(out.decision, 'block')
  assert.match(out.reason, /^doctrine auto-cycle: not sent, the gate could not check this line \(.+\)$/s)
  assert.equal(r.stdout.includes('\n'), false)
})

test('fixture proof: the lone folder holds the script alone, byte for byte; the JSON-escaped payload lacks the marker as written and decodes to a prompt holding it; the environment holds no HERDR_, HC_ or TERM_PROGRAM variable', () => {
  assert.deepEqual(fs.readdirSync(lone), ['dctr-promptgate.mjs'])
  assert.equal(fs.readFileSync(LONE, 'utf8'), fs.readFileSync(SCRIPT, 'utf8'))
  const raw = escaped({ prompt: RESUME_MARK, session_id: 's1' })
  assert.equal(raw.includes(RESUME_MARK), false)
  assert.equal(JSON.parse(raw).prompt, RESUME_MARK)
  assert.deepEqual(Object.keys(ENV).filter((k) => /^(HERDR_|HC_)/.test(k) || k === 'TERM_PROGRAM'), [])
})

test('fixture proof: the tripwire\'s folder holds no PATH delimiter, herdr run through the children\'s PATH is the tripwire, and running it creates the file the no-herdr assertions read', () => {
  assert.equal(bin.includes(path.delimiter), false)
  assert.equal(ENV.PATH.split(path.delimiter)[0], bin)
  assert.equal(fs.existsSync(tripwire), false)
  assert.equal(spawnSync('herdr', [], { env: ENV, timeout: 30000 }).status, 0)
  assert.equal(fs.existsSync(tripwire), true)
  fs.rmSync(tripwire)
})
