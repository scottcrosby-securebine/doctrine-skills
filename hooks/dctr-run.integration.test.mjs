// node:test suite over hooks/dctr-run.mjs's launch line run by a real shell: launchCommand with launchFlags's fragment,
// written to a launch file as lane create and the watcher's start write it, and run as `sh <file>` under `env -i`, so the line carries everything claude gets. claude is a sh stub on the PATH the line was built with,
// logging its working directory, environment and arguments, and appending a line to the launch file that would touch
// a marker if the shell read on past it. Needs node and sh. Files go under one temp directory this file makes and
// removes. Then the stub and the tail probe proved without the unit. Each title names the inputs its test hands the
// launch line and the outcome it asserts, and nothing else.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { launchCommand, launchFlags } from './dctr-run.mjs'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(path.resolve(os.tmpdir()), 'dctr-run-int-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const sq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`
const read = (f) => { try { return fs.readFileSync(f, 'utf8') } catch { return null } }

// The claude stub: one log line per field, then the launch file named in TARGET gets a line that touches <file>.tail.
const bin = path.join(tmp, 'bin'), log = path.join(tmp, 'claude.log'), target = path.join(tmp, 'target')
// The line the stub appends: it reads the launch file's path from TARGET when it runs, so the launch file's path is
// not spelled in it, and makes the marker with the shell's own : and a redirection.
const TAIL_LINE = `: > "$(cat ${sq(target)}).tail"`
fs.mkdirSync(bin)
fs.writeFileSync(path.join(bin, 'claude'), [
  '#!/bin/sh',
  `{ printf 'cwd=%s\\n' "$(pwd -P)"`,
  `  for v in DCTR_ROLE DCTR_CALLER DCTR_RUN CLAUDE_CONFIG_DIR PATH TMPDIR; do eval "printf '%s=%s\\n' $v \\"\\$$v\\""; done`,
  `  for a in "$@"; do printf 'arg=%s\\n' "$a"; done; } > ${sq(log)}`,
  `f=$(cat ${sq(target)}); printf '%s\\n' ${sq(TAIL_LINE)} >> "$f"`,
  ''].join('\n'), { mode: 0o755 })
// The stub's log as { cwd, env, args }.
const logged = () => {
  const lines = (read(log) ?? '').split('\n').filter(Boolean), out = { cwd: null, env: {}, args: [] }
  for (const l of lines) {
    const [k, ...v] = l.split('='), val = v.join('=')
    if (k === 'cwd') out.cwd = val; else if (k === 'arg') out.args.push(val); else out.env[k] = val
  }
  return out
}
// Run `sh <file> ...args` under env -i, the launch file named to the stub; the stub's log, the exit and the tail marker.
const runLaunch = (file, args = []) => {
  fs.rmSync(log, { force: true }); fs.rmSync(`${file}.tail`, { force: true }); fs.writeFileSync(target, file)
  const r = spawnSync('env', ['-i', 'sh', file, ...args], { encoding: 'utf8' })
  return { code: r.status, stderr: r.stderr, got: logged(), tail: fs.existsSync(`${file}.tail`), grew: read(file) }
}

// The run and worktree as lane create lays them out: <run>/model/<role> names the model, <run>/launch/<role>.sh the file.
const run = path.join(tmp, 'run'), wt = path.join(tmp, "wt it's"), modes = path.join(tmp, 'modes')
for (const d of [path.join(run, 'model'), path.join(run, 'launch'), wt, modes]) fs.mkdirSync(d, { recursive: true })
const PATH_AT_BUILD = `${bin}:/usr/bin:/bin`, TMP_AT_BUILD = path.join(tmp, 'child-tmp')
// Write role's launch file as lane create does, under CLAUDE_CONFIG_DIR /x, the stub's PATH and TMP_AT_BUILD.
const writeLaunch = (role, modeFile) => {
  const was = { c: process.env.CLAUDE_CONFIG_DIR, p: process.env.PATH, t: process.env.TMPDIR }
  process.env.CLAUDE_CONFIG_DIR = '/x'; process.env.PATH = PATH_AT_BUILD; process.env.TMPDIR = TMP_AT_BUILD
  try {
    const line = launchCommand({ cwd: wt, role, run, model: `"$(cat ${sq(path.join(run, 'model', role))})"`, flags: launchFlags(modeFile) })
    const file = path.join(run, 'launch', `${role}.sh`)
    fs.writeFileSync(file, `${line}\n`)
    return file
  } finally {
    for (const [k, v] of [['CLAUDE_CONFIG_DIR', was.c], ['PATH', was.p], ['TMPDIR', was.t]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  }
}

test("the launch file for role a, run under env -i, exits 0 and starts claude in the worktree \"wt it's\" with DCTR_ROLE a, DCTR_CALLER a, DCTR_RUN the run, CLAUDE_CONFIG_DIR /x, the PATH and TMPDIR the line was built under, and the arguments --model claude-opus-5-5", () => {
  fs.writeFileSync(path.join(run, 'model', 'a'), 'claude-opus-5-5\n')
  const r = runLaunch(writeLaunch('a', null))
  assert.equal(r.code, 0, r.stderr)
  assert.deepEqual(r.got, { cwd: wt, env: { DCTR_ROLE: 'a', DCTR_CALLER: 'a', DCTR_RUN: run, CLAUDE_CONFIG_DIR: '/x', PATH: PATH_AT_BUILD, TMPDIR: TMP_AT_BUILD }, args: ['--model', 'claude-opus-5-5'] })
})

test('the launch file for role b, its launch line as written, run again after the model file goes from claude-opus-5-5 to claude-sonnet-5, starts claude with --model claude-opus-5-5 and then --model claude-sonnet-5', () => {
  fs.writeFileSync(path.join(run, 'model', 'b'), 'claude-opus-5-5\n')
  const file = writeLaunch('b', null), first = runLaunch(file)
  fs.writeFileSync(path.join(run, 'model', 'b'), 'claude-sonnet-5\n')
  const second = runLaunch(file)
  assert.deepEqual([first.code, first.got.args, second.code, second.got.args], [0, ['--model', 'claude-opus-5-5'], 0, ['--model', 'claude-sonnet-5']])
})

test('the launch file for role c with the mode file modes/pane-c.mode, its line left as written, run as that file reads bypassPermissions, bypassPermissions with a trailing newline, default, bypassPermissionsX, and then is gone: --permission-mode bypassPermissions after the model for the first two, no flag for the last three', () => {
  fs.writeFileSync(path.join(run, 'model', 'c'), 'claude-opus-5-5\n')
  const mode = path.join(modes, 'pane-c.mode'), file = writeLaunch('c', mode), before = read(file)
  const argsFor = (text) => { if (text === null) fs.rmSync(mode, { force: true }); else fs.writeFileSync(mode, text); const r = runLaunch(file); return [r.code, r.got.args] }
  const got = ['bypassPermissions', 'bypassPermissions\n', 'default\n', 'bypassPermissionsX\n', null].map(argsFor)
  const M = ['--model', 'claude-opus-5-5'], F = ['--permission-mode', 'bypassPermissions']
  assert.deepEqual(got, [[0, [...M, ...F]], [0, [...M, ...F]], [0, M], [0, M], [0, M]])
  assert.equal(read(file).split('\n')[0], before.split('\n')[0])
})

test('the launch file for role d run as sh <file> --resume S1 passes --resume S1 to claude after --model claude-opus-5-5', () => {
  fs.writeFileSync(path.join(run, 'model', 'd'), 'claude-opus-5-5\n')
  const r = runLaunch(writeLaunch('d', null), ['--resume', 'S1'])
  assert.deepEqual([r.code, r.got.args], [0, ['--model', 'claude-opus-5-5', '--resume', 'S1']])
})

test('the launch file for role e, appended to by the claude it starts with a line touching <file>.tail, exits 0 and runs nothing after claude exits: the line is in the file and the marker is absent', () => {
  fs.writeFileSync(path.join(run, 'model', 'e'), 'claude-opus-5-5\n')
  const file = writeLaunch('e', null), r = runLaunch(file)
  assert.deepEqual([r.code, r.tail, r.grew.split('\n').filter(Boolean).at(-1)], [0, false, TAIL_LINE])
})

// ---------------------------------------------------------------- the stub and the tail probe, without the unit

test('without the unit: the stub run by a hand-written exec line under env -i logs the cwd, DCTR_ROLE h, DCTR_CALLER h, DCTR_RUN /r, CLAUDE_CONFIG_DIR /x, its PATH, TMPDIR /t and the arguments a b, the other fields empty', () => {
  const file = path.join(tmp, 'hand.sh')
  fs.writeFileSync(file, `cd ${sq(wt)} && exec env DCTR_ROLE=h DCTR_CALLER=h DCTR_RUN=/r CLAUDE_CONFIG_DIR=/x PATH=${sq(PATH_AT_BUILD)} TMPDIR=/t claude a b\n`)
  const r = runLaunch(file)
  assert.deepEqual([r.code, r.got], [0, { cwd: wt, env: { DCTR_ROLE: 'h', DCTR_CALLER: 'h', DCTR_RUN: '/r', CLAUDE_CONFIG_DIR: '/x', PATH: PATH_AT_BUILD, TMPDIR: '/t' }, args: ['a', 'b'] }])
  const bare = path.join(tmp, 'bare.sh')
  fs.writeFileSync(bare, `cd ${sq(wt)} && exec env PATH=${sq(PATH_AT_BUILD)} claude\n`)
  const b = runLaunch(bare)
  assert.deepEqual([b.code, b.got.env], [0, { DCTR_ROLE: '', DCTR_CALLER: '', DCTR_RUN: '', CLAUDE_CONFIG_DIR: '', PATH: PATH_AT_BUILD, TMPDIR: '' }])
})

test('without the unit: the tail probe sees a shell that reads on: a hand-written launch file running claude without exec touches <file>.tail, and the same line with exec does not', () => {
  const plain = path.join(tmp, 'plain.sh'), execd = path.join(tmp, 'exec.sh')
  fs.writeFileSync(plain, `cd ${sq(wt)} && env PATH=${sq(PATH_AT_BUILD)} claude\n`)
  fs.writeFileSync(execd, `cd ${sq(wt)} && exec env PATH=${sq(PATH_AT_BUILD)} claude\n`)
  const p = runLaunch(plain), e = runLaunch(execd)
  assert.deepEqual([p.code, p.tail, e.code, e.tail], [0, true, 0, false])
})
