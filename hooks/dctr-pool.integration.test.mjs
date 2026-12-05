// node:test integration suite over hooks/dctr-pool.mjs's suiteOutcome, read over the results real child processes give
// when run as the mutation runner runs a suite (execFile, the error's code, signal, stdout and stderr). Titles name the
// process each test starts and the outcome it asserts. It spawns node and one path that does not exist, and writes nothing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { suiteOutcome } from './dctr-pool.mjs'

const execFileAsync = promisify(execFile)
const runLike = async (file, args) => {
  try { const { stdout, stderr } = await execFileAsync(file, args, { encoding: 'utf8' }); return { code: 0, out: String(stdout || ''), stdout: String(stdout || ''), stderr: String(stderr || '') } } catch (e) {
    return { code: e.code, signal: e.signal, out: String(e.stdout || '') + String(e.stderr || ''), stdout: String(e.stdout || ''), stderr: String(e.stderr || '') }
  }
}
// The processes, each with the outcome suiteOutcome must give it. NO_SUCH is a path nothing creates.
const NO_SUCH = path.join(os.tmpdir(), 'dctr-no-such-binary-8f2a')
const PROCS = {
  passed: { file: 'node', args: ['-e', 'console.log("PASS  a")'], want: 'clean' },
  failed: { file: 'node', args: ['-e', 'console.log("PASS  a");console.log("FAIL  b");process.exitCode = 1'], want: 'noticed' },
  died: { file: 'node', args: ['-e', 'process.exit(1)'], want: 'silent' },
  failedOnStderr: { file: 'node', args: ['-e', 'console.error("FAIL  b");process.exitCode = 1'], want: 'noticed' },
  killedSilent: { file: 'node', args: ['-e', 'process.kill(process.pid, "SIGKILL")'], want: 'error' },
  killed: { file: 'node', args: ['-e', 'process.stdout.write("FAIL  b\\n", () => process.kill(process.pid, "SIGKILL"))'], want: 'error' },
  unspawnable: { file: NO_SUCH, args: [], want: 'error' },
}
const results = {}
const run = async (name) => (results[name] ??= await runLike(PROCS[name].file, PROCS[name].args))

test('suiteOutcome of a node process killed by SIGKILL with no output, of one killed after printing a FAIL line, and of a spawn of a path that does not exist, is error', async () => {
  assert.equal(suiteOutcome(await run('killedSilent')), PROCS.killedSilent.want)
  assert.equal(suiteOutcome(await run('killed')), PROCS.killed.want)
  assert.equal(suiteOutcome(await run('unspawnable')), PROCS.unspawnable.want)
})

test('suiteOutcome of a node process exiting 0 is clean, exiting 1 after a FAIL line on stdout or on stderr is noticed, and exiting 1 with no output is silent', async () => {
  for (const name of ['passed', 'failed', 'failedOnStderr', 'died']) assert.equal(suiteOutcome(await run(name)), PROCS[name].want, name)
})

test('the seven processes, read without suiteOutcome, give the result shapes the titles claim: code 0, code 1 with FAIL on stdout, code 1 with FAIL on stderr, code 1 without, a null code with SIGKILL and no output, a null code with SIGKILL and a FAIL line, and an errno string with no signal', async () => {
  const r = Object.fromEntries(await Promise.all(Object.keys(PROCS).map(async (n) => [n, await run(n)])))
  assert.ok(Object.keys(PROCS).length === 7)
  for (const n of ['passed', 'failed', 'failedOnStderr', 'died', 'killedSilent', 'killed']) assert.equal(PROCS[n].file, 'node', n)
  assert.ok(r.passed.code === 0 && !/FAIL /.test(r.passed.out), JSON.stringify(r.passed))
  assert.ok(r.failed.code === 1 && /^FAIL /m.test(r.failed.stdout) && r.failed.stderr === '', JSON.stringify(r.failed))
  assert.ok(r.died.code === 1 && r.died.out === '', JSON.stringify(r.died))
  assert.ok(r.failedOnStderr.code === 1 && r.failedOnStderr.stdout === '' && r.failedOnStderr.stderr === 'FAIL  b\n', JSON.stringify(r.failedOnStderr))
  assert.ok(r.killed.code === null && r.killed.signal === 'SIGKILL' && /^FAIL /m.test(r.killed.out), JSON.stringify(r.killed))
  assert.ok(r.killedSilent.code === null && r.killedSilent.signal === 'SIGKILL' && r.killedSilent.out === '', JSON.stringify(r.killedSilent))
  assert.ok(r.unspawnable.code === 'ENOENT' && r.unspawnable.signal == null, JSON.stringify(r.unspawnable))
})
