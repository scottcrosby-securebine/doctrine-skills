// node:test port of the clauses of hooks/dctr-cycle.selftest.mjs, the auto-cycle hook's old selftest, that need a real
// process, git, the herdr shim or symlinks, plus three clauses too slow for hooks/dctr-cycle.test.mjs (1x, 1r and 2y9, the last two pure):
//   - claimHeld over a live and a dead pid (1l); runRoot over fixture git repos (1l5, 3l5); treeHash over git repos
//     (1m, 1m2, 1n, 1o);
//   - hooks/dctr-cycle.mjs spawned as `node hooks/dctr-cycle.mjs` with its payload on stdin, end to end over fixture
//     projects (clause 2): one fixture per E8-D7 precondition with that precondition alone false, one per D2 pause code the hook writes (R1 to
//     R13 and R17; R14, R15, R16 and R18 are the typer's; the one paused line it writes with no code, the Codex
//     watcher's unknown-background line, is 1d12 in hooks/dctr-codex.hooks.integration.test.mjs),
//     the Notification, StopFailure and UserPromptSubmit events, the alerts and the token, the limits.log line, the
//     permission mode file and the session file beside it (2pm10 to 2pm12, E20-R50 and R51), the contained case, a symlinked hooks directory and unreadable stdin; dctr-restore.mjs is
//     spawned once (2c10) and dctr-project.mjs status for 2g2 and 3a18;
//   - runHook from dctr-cycle.mjs called in this process over every hook-event sequence of up to 4 steps (1x), whose
//     cost (about a minute of filesystem calls) keeps it out of the fast file, which walks the same oracle to 3 steps;
//   - the pause model enumerated over every record sequence of up to 4 lines (1r, about 8 s) and resetTime over twelve
//     zones' transitions (2y9, about 5 s), both pure;
//   - the fixture proofs (clause 3) that read those fixtures without the hook.
// The hook runs under a `herdr` PATH shim that logs every call and answers `pane get` with one pane (its session from
// SHIM_SESSION, none with SHIM_NOSESSION, a failure with SHIM_FAIL), never reaching a herdr server, and DCTR_TYPER_SCRIPT
// points at a stub that takes the typer's claim and records its launch arguments. Of the caller's environment every
// child this file spawns gets only PATH, HOME, USER, LOGNAME, SHELL, LANG, LC_* and TZ, with TMPDIR set to this file's
// temp tree; to those this file adds, for the hook, CLAUDE_CONFIG_DIR under the tree, git's author and committer, GIT_CONFIG_GLOBAL=
// /dev/null and GIT_CONFIG_NOSYSTEM=1, the shim first on PATH, the typer stub, and HERDR_ENV=1, TERM_PROGRAM=herdr and
// HERDR_PANE_ID=w9:p1 (a herdr TUI pane), plus what each test sets. No DCTR_*, HERDR_*, CLAUDE_* or CODEX_* variable of
// the caller reaches a child or this process's own in-process calls (they are deleted at load). The fixture repos are
// built with that git environment and -c commit.gpgsign=false -c core.hooksPath=/dev/null. Every child this file waits
// on runs under a 30 s timeout with SIGKILL, and one that times out, dies on a signal or fails to spawn throws.
//
// Tests run in file order, which is the old file's order, over one temp tree this file makes, sets as TMPDIR and
// removes: the runs share the herdr pane w9:p1 and the token value last published there, so each test makes the hook
// runs the old file made just before its clause, then asserts. A test that reads what an earlier test made throws a
// plain Error when that setup did not complete. Every title starts with the old clause id and names the case its
// fixture belongs to and that fixture's answer. Where the old clause compared a unit's whole return, so does its test,
// and where it read a return's fields, a pattern or an oracle (1r, 1x, 1m, 1o, 2g2 and 3r2 among them), its test reads
// the same, never less. The hook's
// output, record lines and herdr calls are matched as the old clause matched them, each conjunct asserted on its own.
// "Without the hook" tests (old clause 3*) prove a fixture carries its case without running the hook.
// Needs node, git, sh, find and a filesystem that takes symlinks.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync, execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import { parseRecord } from './dctr-record.mjs'
import {
  pausedSinceClaim, autoCycleActive, pauseAction, pauseMessage, pausedToken, LAUNCH_MESSAGE, treeExcludes,
  standingPauses, pauseStands, claimKey, pausedAfterWarned, autocycleToken, pauseActionAt, backgroundLive, inFlightIds,
} from './dctr-pauses.mjs'
import { typerStep } from './dctr-typerstep.mjs'
import { CODEX_ROLE } from './dctr-naming.mjs'
import { runRoot, resetTime } from './dctr-run.mjs'
import { hostOf } from './dctr-codexhost.mjs'
import * as state from './dctr-state.mjs'
import { runHook } from './dctr-cycle.mjs'
import { sessionFileOf } from './dctr-host.mjs'

// No variable of a live session or run reaches this process's in-process calls (a DCTR_RUN would send 1x's
// StopFailure to that run's limits.log), and its git calls read no config of the caller's.
for (const k of Object.keys(process.env)) if (/^(DCTR_|HERDR_|CLAUDE_|CODEX_|GIT_)/.test(k)) delete process.env[k]
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-cycle-int-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
process.env.TMPDIR = tmp
// The hook writes the pane's mode file under the config dir, which must never be the real one here.
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'config')
Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' })
const { claimHeld, claimFile, treeHash, stateDir, seatsDir, stopFactsFile, autoCycleDir } = state

const LIMIT = { timeout: 30000, killSignal: 'SIGKILL' }
// A child's result, thrown on a spawn failure, a timeout or a signal.
const checked = (r, what) => { if (r.error) throw r.error; if (r.signal) throw new Error(`${what} died on ${r.signal}`); return r }
const rec = (...ls) => parseRecord(ls.join('\n')).entries
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const rows = (t) => { assert.ok(t.length > 0, 'the fixture table is empty'); return t }
const done = new Set()
const need = (...steps) => { for (const s of steps) if (!done.has(s)) throw new Error(`prerequisite setup ${s} did not complete`) }

const callerEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TZ)$/.test(k))), TMPDIR: tmp }
const genv = { ...callerEnv, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
const GITC = ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null']
const git = (repo, ...args) => execFileSync('git', ['-C', repo, ...GITC, ...args], { encoding: 'utf8', env: genv, stdio: ['ignore', 'pipe', 'pipe'], ...LIMIT }).trim()
const gitAt = (repo, when, ...args) => execFileSync('git', ['-C', repo, ...GITC, ...args], { env: { ...genv, GIT_COMMITTER_DATE: new Date(when).toISOString() }, stdio: ['ignore', 'pipe', 'pipe'], ...LIMIT })
function repo(dir, ignore = 'SESSION_MEMORY.md\ndocs/handoffs/\n') {
  fs.mkdirSync(dir, { recursive: true })
  git(dir, 'init', '-q')
  write(path.join(dir, 'src.txt'), 'one\n'); write(path.join(dir, '.gitignore'), ignore)
  git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'init')
  return dir
}

// ---------------------------------------------------------------- clause 1: the state helpers over real processes and git

let deadPid = null
test('1l: claimHeld is true for a claim whose pid is alive, and false for a dead pid, a claim with no pid and no claim (S3)', () => {
  deadPid = Number(checked(spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8', env: callerEnv, ...LIMIT }), 'node').stdout.trim())
  write(path.join(tmp, 'c-live'), JSON.stringify({ pid: process.pid })); write(path.join(tmp, 'c-dead'), JSON.stringify({ pid: deadPid })); write(path.join(tmp, 'c-empty'), '{}')
  done.add('1l')
  assert.equal(claimHeld(path.join(tmp, 'c-live')), true)
  assert.equal(claimHeld(path.join(tmp, 'c-dead')), false)
  assert.equal(claimHeld(path.join(tmp, 'c-empty')), false)
  assert.equal(claimHeld(path.join(tmp, 'nope')), false)
})

// E15-D94: the run root and the role. One checkout whose project file names Records, read from a subdirectory so the
// root is the git top level and not the cwd; another repo with no project file and a worktree of it; a checkout whose
// Records is none; a directory in no repo, and one in no repo holding a project file; two headers the project parser
// reads in its own way: an empty Records value does not take the next line, and a bare `## ` line does not end the header.
const RR = {}
const realOr = (p) => (typeof p === 'string' && fs.existsSync(p) ? fs.realpathSync(p) : p)
test('1l5: runRoot gives DCTR_RUN when set; with no DCTR_RUN and the role orchestrator, <Records>/orchestrate of the git top level holding the cwd, Records from that repo\'s project file header; else null (E15-D94)', () => {
  RR.own = repo(path.join(tmp, 'rr-own'), '')
  write(path.join(RR.own, 'docs/PROJECT.md'), '# Project: rr\nState: Ruled\nRecords: .doctrine/records\n\n## End state\nRecords: elsewhere\n')
  fs.mkdirSync(path.join(RR.own, 'src/deep'), { recursive: true })
  RR.other = repo(path.join(tmp, 'rr-other'), '')
  RR.wt = path.join(RR.other, '.claude/worktrees/lane-a')
  git(RR.other, 'worktree', 'add', '-q', '-b', 'lane-a', RR.wt)
  RR.none = repo(path.join(tmp, 'rr-none'), '')
  write(path.join(RR.none, 'docs/PROJECT.md'), '# Project: rr\nRecords: none\n')
  RR.bare = path.join(tmp, 'rr-bare'); fs.mkdirSync(RR.bare, { recursive: true })
  RR.bareDoc = path.join(tmp, 'rr-bare-doc')
  write(path.join(RR.bareDoc, 'docs/PROJECT.md'), '# P\nRecords: records\n## A\n')
  RR.empty = repo(path.join(tmp, 'rr-empty'), '')
  write(path.join(RR.empty, 'docs/PROJECT.md'), '# P\nRecords:\nnotes\n## A\n')
  RR.hash = repo(path.join(tmp, 'rr-hash'), '')
  write(path.join(RR.hash, 'docs/PROJECT.md'), '# P\n## \nRecords: r\n## A\n')
  RR.run = path.join(tmp, 'rr-run')
  done.add('1l5')
  const CASES = [
    ['DCTR_RUN in a lane worktree of another repo', { DCTR_RUN: RR.run, DCTR_ROLE: 'lane-a' }, RR.wt, RR.run],
    ['DCTR_RUN wins over the orchestrator role', { DCTR_RUN: RR.run, DCTR_ROLE: 'orchestrator' }, RR.own, RR.run],
    ['orchestrator in its own checkout, from a subdirectory', { DCTR_ROLE: 'orchestrator' }, path.join(RR.own, 'src/deep'), path.join(fs.realpathSync(RR.own), '.doctrine/records/orchestrate')],
    ['neither variable in that checkout', {}, RR.own, null],
    ['a lane role with no DCTR_RUN', { DCTR_ROLE: 'lane-a' }, RR.own, null],
    ['orchestrator in a repo with no project file', { DCTR_ROLE: 'orchestrator' }, RR.wt, null],
    ['orchestrator in a checkout whose Records is none', { DCTR_ROLE: 'orchestrator' }, RR.none, null],
    ['orchestrator outside any repo', { DCTR_ROLE: 'orchestrator' }, RR.bare, null],
    ['orchestrator outside any repo, in a directory holding a project file that names Records', { DCTR_ROLE: 'orchestrator' }, RR.bareDoc, null],
    ['orchestrator whose Records line is empty above another line', { DCTR_ROLE: 'orchestrator' }, RR.empty, null],
    ['orchestrator whose Records line follows a bare ## line', { DCTR_ROLE: 'orchestrator' }, RR.hash, path.join(fs.realpathSync(RR.hash), 'r/orchestrate')],
  ]
  for (const [name, env, cwd, want] of rows(CASES)) assert.equal(realOr(runRoot(env, cwd)), realOr(want), name)
})
const ancestors = (d) => { const out = []; for (let x = path.resolve(d); ; x = path.dirname(x)) { out.push(x); if (path.dirname(x) === x) return out } }
const top = (d) => { try { return fs.realpathSync(execFileSync('git', ['-C', d, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', env: { ...genv, GIT_CEILING_DIRECTORIES: fs.realpathSync(tmp) }, stdio: ['ignore', 'pipe', 'ignore'], ...LIMIT }).trim()) } catch (e) { if (typeof e.status === 'number' && e.signal == null) return null; throw e } }
// The two header fixtures' raw lines, read with neither parseDoc nor docHeader; a line regex's reading over the text
// above `\n## ` is the independent control: the fixtures are only worth their cases while it disagrees with runRoot's.
test("3l5: without runRoot: the subdirectory's git top level is the own checkout and not the cwd, its project file's header names Records once above its first section, the worktree's top level holds no project file, the none checkout says none, the bare directories are in no repo, one holding a project file that names Records, and the two header fixtures carry an empty Records value above a plain line and a bare ## line above Records, which a line regex reads as notes and nothing", () => {
  need('1l5')
  const rrLines = (r) => fs.readFileSync(path.join(r, 'docs/PROJECT.md'), 'utf8').split('\n')
  const emptyLines = rrLines(RR.empty), hashLines = rrLines(RR.hash)
  const emptyAt = emptyLines.indexOf('Records:'), hashAt = hashLines.indexOf('Records: r')
  assert.equal(top(path.join(RR.own, 'src/deep')), fs.realpathSync(RR.own))
  assert.notEqual(fs.realpathSync(path.join(RR.own, 'src/deep')), fs.realpathSync(RR.own))
  assert.equal(fs.readFileSync(path.join(RR.own, 'docs/PROJECT.md'), 'utf8').split('\n## ')[0].match(/^Records: .doctrine\/records$/gm)?.length, 1)
  assert.equal(top(RR.wt), fs.realpathSync(RR.wt))
  assert.equal(fs.existsSync(path.join(RR.wt, 'docs/PROJECT.md')), false)
  assert.match(fs.readFileSync(path.join(RR.none, 'docs/PROJECT.md'), 'utf8'), /^Records: none$/m)
  assert.ok(ancestors(RR.bare).every((d) => !fs.existsSync(path.join(d, '.git'))))
  assert.ok(ancestors(RR.bareDoc).every((d) => !fs.existsSync(path.join(d, '.git'))))
  assert.match(fs.readFileSync(path.join(RR.bareDoc, 'docs/PROJECT.md'), 'utf8'), /^Records: records$/m)
  assert.ok(emptyAt > 0)
  assert.match(emptyLines[emptyAt + 1], /^[a-z]+$/)
  assert.equal(emptyLines.findIndex((l) => l.startsWith('## ')), emptyAt + 2)
  assert.equal(hashLines.findIndex((l) => l.startsWith('##')), 1)
  assert.equal(hashLines[1], '## ')
  assert.equal(hashAt, 2)
  assert.equal(hashLines.findIndex((l) => /^## \S/.test(l)), 3)
  const regexReads = [RR.empty, RR.hash].map((r) => ('\n' + fs.readFileSync(path.join(r, 'docs/PROJECT.md'), 'utf8')).split(/\n(?=## )/)[0].match(/^Records:\s?(.*)$/gm)?.at(-1).replace(/^Records:\s?/, '').trim() ?? '')
  assert.deepStrictEqual(regexReads, ['notes', ''])
})

const EX = (r) => treeExcludes(path.join(r, '.doctrine/records/r.md'), r)
const H = {}
test('1m: treeHash: a docs(session) commit of the memory file, a handoff, the record, its run-state file and the stop file changes nothing, a leftover dirty file stays the same, a new edit changes it (B7)', () => {
  const h1 = H.h1 = path.join(tmp, 'hash1')
  repo(h1, '')
  write(path.join(h1, 'SESSION_MEMORY.md'), 'm1'); write(path.join(h1, 'docs/handoffs/a.md'), 'h1'); write(path.join(h1, '.doctrine/records/r.md'), 'r1')
  git(h1, 'add', '-A'); git(h1, 'commit', '-q', '-m', 'docs(session): one')
  write(path.join(h1, 'leftover.txt'), 'dirty')
  const indexView = () => `${git(h1, 'status', '--porcelain')}|${git(h1, 'diff', '--cached', '--name-only')}|${git(h1, 'ls-files', '--stage')}`
  H.viewBefore = indexView()
  H.hA = treeHash([h1], EX)
  H.viewAfter = indexView()
  write(path.join(h1, 'SESSION_MEMORY.md'), 'm2'); write(path.join(h1, 'docs/handoffs/b.md'), 'h2'); write(path.join(h1, '.doctrine/records/r.md'), 'r2')
  write(path.join(h1, '.doctrine/auto-cycle.stop'), ''); write(path.join(h1, '.doctrine/records/r-run-state.md'), 'c')
  git(h1, 'add', '-A'); git(h1, 'commit', '-q', '-m', 'docs(session): two'); fs.rmSync(path.join(h1, '.doctrine/auto-cycle.stop'))
  H.hB = treeHash([h1], EX)
  write(path.join(h1, 'src.txt'), 'two\n'); fs.utimesSync(path.join(h1, 'src.txt'), 1700000000, 1700000000)
  H.hC = treeHash([h1], EX)
  // RB4: an edit of the same size with the same mtime as the content staged in the real index, which that index's stat
  // cache cannot see (ctime left out of the comparison, so the case does not hang on which second the write lands in).
  git(h1, 'config', 'core.trustctime', 'false'); git(h1, 'add', 'src.txt')
  H.srcStat = fs.statSync(path.join(h1, 'src.txt'))
  write(path.join(h1, 'src.txt'), 'six\n'); fs.utimesSync(path.join(h1, 'src.txt'), 1700000000, 1700000000)
  H.hD = treeHash([h1], EX)
  write(path.join(h1, 'notes/run-state.md'), 'real work')
  H.hE = treeHash([h1], EX)
  done.add('1m')
  assert.match(H.hA, /^[0-9a-f]{40}$/)
  assert.equal(H.hA, H.hB)
  assert.notEqual(H.hB, H.hC)
})
test("1m2: treeHash: a same-size edit with the same mtime changes the hash, and so does a file named run-state that is not the record's (RB4, SP4)", () => {
  need('1m')
  assert.notEqual(H.hD, H.hC)
  assert.notEqual(H.hE, H.hD)
  assert.equal(fs.statSync(path.join(H.h1, 'src.txt')).mtimeMs, H.srcStat.mtimeMs)
  assert.equal(fs.statSync(path.join(H.h1, 'src.txt')).size, H.srcStat.size)
})
test("1n: treeHash leaves the real index alone: status, staged names and the index's entries are the same after it, the leftover file untracked", () => {
  need('1m')
  assert.equal(H.viewBefore, H.viewAfter)
  assert.ok(H.viewBefore.startsWith('?? leftover.txt|'), H.viewBefore)
})
test('1o: treeHash over two repos is the sha1 of both tree ids, not a git object in either (F7)', () => {
  need('1m')
  const h2 = repo(path.join(tmp, 'hash2'))
  const hTwo = treeHash([H.h1, h2], EX), hSecond = treeHash([h2], () => [])
  const notObject = (r, id) => { try { git(r, 'cat-file', '-e', id); return false } catch (e) { if (typeof e.status === 'number' && e.signal == null) return true; throw e } }
  assert.match(hTwo, /^[0-9a-f]{40}$/)
  assert.notEqual(hTwo, H.hC)
  assert.notEqual(hTwo, hSecond)
  assert.equal(notObject(H.h1, hTwo), true)
  assert.equal(notObject(h2, hTwo), true)
  assert.equal(notObject(H.h1, H.hC), false)
})

// ---------------------------------------------------------------- clause 2: the hook end to end (T7)

const hook = path.join(import.meta.dirname, 'dctr-cycle.mjs')
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
fs.writeFileSync(path.join(bin, 'herdr'), `#!/usr/bin/env node
const fs = require('fs')
const args = process.argv.slice(2)
fs.appendFileSync(process.env.SHIM_LOG, JSON.stringify(args) + '\\n')
if (args[0] === 'pane' && args[1] === 'get') {
  if (process.env.SHIM_FAIL) { process.stderr.write('{"error":{"code":"server_error"}}\\n'); process.exit(1) }
  console.log(JSON.stringify({ result: { pane: { pane_id: args[2], agent_status: 'idle', focused: true, ...(process.env.SHIM_NOSESSION ? {} : { agent_session: { value: process.env.SHIM_SESSION } }) } } }))
}
process.exit(0)
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
const stub = path.join(tmp, 'typer-stub.mjs')
// The stub takes the claim as the typer would, then records its launch.
fs.writeFileSync(stub, `import fs from 'node:fs'
const { claimFile, reserveMarker } = await import(${JSON.stringify(path.join(import.meta.dirname, 'dctr-state.mjs'))})
const a = JSON.parse(process.argv[2])
try { reserveMarker(claimFile(a.session, a.keyLine)) } catch { process.exit(0) }
fs.appendFileSync(process.env.STUB_LOG, process.argv[2] + '\\n')
`)

// A herdr TUI pane, so the hook reads HERDR_PANE_ID as its pane (herdrPane), whatever terminal runs the suite.
const baseEnv = { ...genv, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR, PATH: `${bin}:${callerEnv.PATH}`, DCTR_TYPER_SCRIPT: stub, HERDR_PANE_ID: 'w9:p1', HERDR_ENV: '1', TERM_PROGRAM: 'herdr' }
const T0 = Date.parse('2026-09-24T01:00:00Z')

/**
 * One fixture project: a git repo whose memory file names a handoff naming the record; the record carries on, the
 * session's warned line and `lines`; the gauge latch says when it warned; the handoff was written after that.
 * `tracked` commits the memory file and the handoff (a backup commit) instead of ignoring them; `sibling` puts the
 * record in a second repo beside the project.
 */
function fixture(name, { lines = [], state: st = 'Open', warned = true, tracked = false, commit = true, commitAt = T0 + 6000, sibling = false, handoffAt = T0 + 5000, latch = true, noHead = false } = {}) {
  const dir = path.join(tmp, 'fx', name)
  const proj = repo(path.join(dir, 'proj'), tracked ? '' : 'SESSION_MEMORY.md\ndocs/handoffs/\n')
  const recRoot = sibling ? repo(path.join(dir, 'track'), '') : proj
  const ref = sibling ? 'track/.doctrine/records/r.md' : '.doctrine/records/r.md'
  const record = path.join(recRoot, '.doctrine/records/r.md')
  const session = `s-${name}`
  write(record, ['# e8-fixture record', 'Wrapper: doctrine-code', '', '- State: Open', '- auto-cycle: on cap 10 tier 60%',
    ...(warned ? [`- auto-cycle: warned ${session} 60%`] : []), ...lines, ...(st === 'Open' ? [] : [`- State: ${st}`]), ''].join('\n'))
  const handoff = path.join(proj, 'docs/handoffs/h.md')
  write(path.join(proj, 'SESSION_MEMORY.md'), '# Session memory\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md | state: open\n')
  write(handoff, `supersedes: none\nphase: \`e8-fixture\`, state: Open\nrecord: \`${ref}\`\nwrapper: doctrine-code\n\n# Handoff\n`)
  fs.utimesSync(handoff, new Date(handoffAt), new Date(handoffAt))
  if (tracked && commit) { git(proj, 'add', '-A'); gitAt(proj, commitAt, 'commit', '-q', '-m', 'docs(session): backup') }
  if (noHead) fs.rmSync(path.join(proj, '.git', 'HEAD'))
  if (latch) write(path.join(stateDir(session), 'gauge.json'), JSON.stringify({ session_id: session, warned: true, warnedAt: T0 }))
  const transcript = path.join(dir, 't.jsonl'); write(transcript, '{"type":"assistant"}\n')
  return { name, dir, proj, recRoot, record, session, transcript, shimLog: path.join(dir, 'shim.log'), stubLog: path.join(dir, 'stub.log') }
}
const payload = (f, more = {}) => ({
  hook_event_name: 'Stop', session_id: f.session, transcript_path: f.transcript, cwd: f.proj, stop_hook_active: false,
  last_assistant_message: 'Handoff written.\nauto-cycle: ready', background_tasks: [], session_crons: [], ...more,
})
function run(f, more = {}, extraEnv = {}) {
  const r = checked(spawnSync(process.execPath, [hook], { input: JSON.stringify(payload(f, more)), env: { ...baseEnv, SHIM_LOG: f.shimLog, STUB_LOG: f.stubLog, SHIM_SESSION: f.session, ...extraEnv }, encoding: 'utf8', ...LIMIT }), 'the hook')
  let j = null
  try { j = r.stdout ? JSON.parse(r.stdout) : null } catch { /* the test reports it */ }
  return { code: r.status, out: r.stdout, err: r.stderr, msg: j?.systemMessage || '' }
}
const calls = (f) => (fs.existsSync(f.shimLog) ? fs.readFileSync(f.shimLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
const pausedRaw = (f) => fs.readFileSync(f.record, 'utf8').split('\n').filter((l) => l.startsWith('- auto-cycle paused: '))
// The paused lines as most tests compare them, the writer's ` [session <id>]` tag dropped; 2b9 reads them raw.
const paused = (f) => pausedRaw(f).map((l) => l.replace(/ \[session [^\s\]]+\]$/, ''))
const launched = (r) => r.msg.includes(LAUNCH_MESSAGE)
const reads = (f) => calls(f).filter((c) => c[1] === 'get').length
const metas = (f) => calls(f).filter((c) => c[1] === 'report-metadata')
const toasts = (f) => calls(f).filter((c) => c[0] === 'notification')
const show = (f, r) => `code ${r.code} msg ${JSON.stringify(r.msg)} err ${r.err.trim()} paused ${JSON.stringify(paused(f))} calls ${JSON.stringify(calls(f))}`
const NO_RUN = { code: 0, msg: '', err: '' }

// The all-true fixtures launch.
const G = {}
test('2a: all preconditions true: the typer is launched with its facts, the launch message printed, no paused line, the pane read once, exit 0 (E8-D7)', () => {
  G.good = fixture('all-true'); G.goodBefore = Date.now(); G.goodR = run(G.good); G.goodAfter = Date.now()
  G.codeReady = fixture('ready-in-code'); G.codeReadyR = run(G.codeReady, { last_assistant_message: 'Handoff written.\n\n`auto-cycle: ready`' })
  G.goodT = fixture('all-true-tracked', { tracked: true }); G.goodTR = run(G.goodT)
  G.goodS = fixture('all-true-sibling', { sibling: true }); G.goodSR = run(G.goodS)
  done.add('2a')
  const { good, goodR } = G
  assert.ok(launched(goodR), show(good, goodR))
  assert.equal(paused(good).length, 0, show(good, goodR))
  assert.equal(reads(good), 1, show(good, goodR))
  assert.equal(goodR.code, 0)
})
test('2a3: all true, the message ending in the ready line wrapped in inline code: the typer is launched and no paused line written (K4-RL)', () => {
  need('2a')
  assert.ok(launched(G.codeReadyR), show(G.codeReady, G.codeReadyR))
  assert.equal(paused(G.codeReady).length, 0)
})
test('2b: all true with the handoff and memory file tracked and committed, and with the record in a second repo: each launched (E8-D7)', () => {
  need('2a')
  assert.ok(launched(G.goodTR), show(G.goodT, G.goodTR))
  assert.ok(launched(G.goodSR), show(G.goodS, G.goodSR))
})
// herdr-core, measured 2026-11-21: a core first started from a herdr TUI pane hands that pane's HERDR_* to every terminal it runs.
const CORE = { HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_WORKSPACE_ID: 'w2Z' }
test('2a4: all preconditions true in herdr-core with the leaked HERDR_*: no typer, exit 0, the not-in-a-herdr-pane pause as the one paused line, and herdr called zero times', () => {
  const core = fixture('all-true-core'), coreR = run(core, {}, CORE)
  assert.ok(!launched(coreR), show(core, coreR))
  assert.equal(coreR.code, 0)
  assert.deepStrictEqual(paused(core), ['- auto-cycle paused: could not type into the pane: this session is not in a herdr pane'])
  assert.deepStrictEqual(calls(core), [])
})
test('3a4: without the hook: the herdr-core env carries HC_TERMINAL_ID, a TERM_PROGRAM other than herdr, and the leaked HERDR_ENV=1 and pane id, over a base env that is a herdr TUI pane', () => {
  assert.ok(Boolean(CORE.HC_TERMINAL_ID))
  assert.notEqual(CORE.TERM_PROGRAM, 'herdr')
  assert.equal(CORE.HERDR_ENV, '1')
  assert.ok(Boolean(CORE.HERDR_PANE_ID))
  assert.equal(baseEnv.TERM_PROGRAM, 'herdr')
  assert.equal(baseEnv.HERDR_ENV, '1')
})
// A second session in the same repo follows the same kickoff to the same record. Its idle prompt, permission prompt
// and API error are written tagged with its session, and none of them holds this session's cycle, names itself in
// this session's pane token or shows in this session's pane message; this session's own permission prompt, written
// after the other session's, is not refused by the dedup and holds it (EP1-B1, B5, EP2-B2 to B4).
const LANE = { HERDR_PANE_ID: 'w9:plane' }, feLane = { session_id: 's-lane' }
const lanePauses = (f) => {
  run(f, { ...feLane, last_assistant_message: 'lane turn done' }, LANE)
  run(f, { ...feLane, hook_event_name: 'Notification', notification_type: 'idle_prompt' }, LANE)
  run(f, { ...feLane, hook_event_name: 'Notification', notification_type: 'permission_prompt' }, LANE)
  run(f, { ...feLane, hook_event_name: 'StopFailure', error: 'overloaded' }, LANE)
}
test("2b9: another session's idle prompt, permission prompt and API error are written tagged with it and do not hold this session's cycle, name themselves in its pane token or show in its pane message; its own permission prompt after them is written and holds it", () => {
  const fe = fixture('foreign-event'); lanePauses(fe)
  const feR = run(fe, {}, { HERDR_PANE_ID: 'w9:pfe' })
  const feMine = metas(fe).filter((c) => c[2] === 'w9:pfe').map((c) => c[6])
  const oe = fixture('own-after-foreign'); lanePauses(oe)
  const oePerm = run(oe, { hook_event_name: 'Notification', notification_type: 'permission_prompt' })
  const oeR = run(oe)
  assert.deepStrictEqual(pausedRaw(fe), ['- auto-cycle paused: session idle, waiting for you [session s-lane]', '- auto-cycle paused: waiting for your permission approval [session s-lane]', '- auto-cycle paused: Claude API error: overloaded [session s-lane]'])
  assert.ok(launched(feR), show(fe, feR))
  assert.ok(!feR.msg.includes('auto-cycle paused'), feR.msg)
  assert.ok(feMine.length > 0)
  assert.ok(feMine.every((v) => !v.includes('paused')), JSON.stringify(feMine))
  assert.equal(pausedRaw(oe).at(-1), `- auto-cycle paused: waiting for your permission approval [session ${oe.session}]`)
  assert.equal(paused(oe).length, 4)
  assert.ok(oePerm.msg.includes('waiting for your permission approval'), oePerm.msg)
  assert.ok(!launched(oeR), show(oe, oeR))
})
// The other session's hook has appended its permission pause but not yet alerted or shown it when this session's Stop
// runs: this session neither shows it, publishes it as its token, nor takes the markers (RT3-3).
test("2b10: another session's pause appended but not yet alerted: this session's Stop launches, shows nothing, publishes no paused token and raises no toast; the writer's next event shows and toasts it in its own pane", () => {
  const il = fixture('interleaved-foreign')
  fs.appendFileSync(il.record, '- auto-cycle paused: waiting for your permission approval [session s-lane]\n')
  const ilR = run(il, {}, { HERDR_PANE_ID: 'w9:pil' }), ilMine = metas(il).filter((c) => c[2] === 'w9:pil').map((c) => c[6]), ilToasts = toasts(il).length
  const ilLane = run(il, { ...feLane, last_assistant_message: 'lane turn done' }, LANE)
  assert.ok(launched(ilR), show(il, ilR))
  assert.ok(!ilR.msg.includes('waiting for your permission'))
  assert.ok(ilMine.length > 0)
  assert.ok(ilMine.every((v) => !v.includes('paused')), JSON.stringify(ilMine))
  assert.equal(ilToasts, 0)
  assert.equal(toasts(il).length, 1)
  assert.ok(ilLane.msg.includes('waiting for your permission approval'), ilLane.msg)
})
// A git that stops at a filesystem boundary unless told to cross one, in a project whose .git the walk finds (SR5).
const B = {}
test('2b2: all true in a project with no .git above it: no R10, and the Stop goes on to read the pane once (SR5)', () => {
  B.boundaryBin = path.join(tmp, 'boundary-bin')
  const realGitPath = checked(spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8', env: callerEnv, ...LIMIT }), 'sh').stdout.trim()
  write(path.join(B.boundaryBin, 'git'), `#!/bin/sh\n[ -n "$GIT_DISCOVERY_ACROSS_FILESYSTEM" ] || case " $* " in *" rev-parse "*) printf 'fatal: not a git repository (or any parent up to mount point /)\\nStopping at filesystem boundary (GIT_DISCOVERY_ACROSS_FILESYSTEM not set).\\n' >&2; exit 128;; esac\nexec ${realGitPath} "$@"\n`)
  fs.chmodSync(path.join(B.boundaryBin, 'git'), 0o755)
  B.noGit = fixture('no-git'); fs.rmSync(path.join(B.noGit.proj, '.git'), { recursive: true })
  const r = run(B.noGit)
  done.add('2b2')
  // The tree hash needs git, so such a project still pauses later; what this test pins is that the handoff reads landed.
  assert.ok(!paused(B.noGit).some((l) => l.includes('handoff not written')), show(B.noGit, r))
  assert.equal(reads(B.noGit), 1, show(B.noGit, r))
})
test('2b3: all true with the handoff tracked and committed, git stopping at a filesystem boundary unless told to cross one: launched, no paused line (SR5)', () => {
  need('2b2')
  B.crossT = fixture('boundary-tracked', { tracked: true }); const r = run(B.crossT, {}, { PATH: `${B.boundaryBin}:${baseEnv.PATH}` })
  done.add('2b3')
  assert.ok(launched(r), show(B.crossT, r))
  assert.equal(paused(B.crossT).length, 0)
})
// The session's directory has no .git, and its docs directory is a link into the repository where the handoff is
// tracked and has no commit since the warning.
test('2b4: all true but the handoff, reached through a symlinked docs directory, uncommitted in its repository: paused R10, not launched (SR7)', () => {
  B.linkedDocs = fixture('linked-docs', { tracked: true, commit: false }); B.linkedLane = path.join(B.linkedDocs.dir, 'lane')
  fs.mkdirSync(B.linkedLane); fs.copyFileSync(path.join(B.linkedDocs.proj, 'SESSION_MEMORY.md'), path.join(B.linkedLane, 'SESSION_MEMORY.md'))
  for (const d of ['docs', '.doctrine']) fs.symlinkSync(path.join(B.linkedDocs.proj, d), path.join(B.linkedLane, d))
  const r = run(B.linkedDocs, { cwd: B.linkedLane })
  done.add('2b4')
  assert.ok(!launched(r), show(B.linkedDocs, r))
  assert.ok(paused(B.linkedDocs).some((l) => l.includes('handoff not written')), show(B.linkedDocs, r))
})
// The session's directory has no .git, and its handoff file is itself a link to the repository's copy, uncommitted there.
test('2b5: all true but the handoff file, itself a link, uncommitted in the repository it reaches: paused R10, not launched (SR8)', () => {
  B.linkedFile = fixture('linked-file', { tracked: true, commit: false }); B.linkedFileLane = path.join(B.linkedFile.dir, 'lane')
  fs.mkdirSync(path.join(B.linkedFileLane, 'docs/handoffs'), { recursive: true }); fs.copyFileSync(path.join(B.linkedFile.proj, 'SESSION_MEMORY.md'), path.join(B.linkedFileLane, 'SESSION_MEMORY.md'))
  fs.symlinkSync(path.join(B.linkedFile.proj, '.doctrine'), path.join(B.linkedFileLane, '.doctrine')); fs.symlinkSync(path.join(B.linkedFile.proj, 'docs/handoffs/h.md'), path.join(B.linkedFileLane, 'docs/handoffs/h.md'))
  const r = run(B.linkedFile, { cwd: B.linkedFileLane })
  done.add('2b5')
  assert.ok(!launched(r), show(B.linkedFile, r))
  assert.ok(paused(B.linkedFile).some((l) => l.includes('handoff not written')), show(B.linkedFile, r))
})
// The project is a repository whose handoff is a link, committed after the warning, to a file outside every repository,
// and its memory file is modified and uncommitted.
test('2b6: all true but the memory file, modified and uncommitted in a project whose handoff is a committed link to a file outside every repository: paused R10, not launched (SR10)', () => {
  B.outLinkC = fixture('out-link', { tracked: true, commit: false }); B.outLinkTarget = path.join(B.outLinkC.dir, 'out/h.md'); B.outLinkH = path.join(B.outLinkC.proj, 'docs/handoffs/h.md')
  fs.mkdirSync(path.dirname(B.outLinkTarget)); fs.renameSync(B.outLinkH, B.outLinkTarget); fs.symlinkSync(B.outLinkTarget, B.outLinkH); git(B.outLinkC.proj, 'add', '-A')
  gitAt(B.outLinkC.proj, T0 + 6000, 'commit', '-q', '-m', 'docs(session): backup')
  fs.appendFileSync(path.join(B.outLinkC.proj, 'SESSION_MEMORY.md'), 'unlanded edit\n')
  const r = run(B.outLinkC)
  done.add('2b6')
  assert.ok(!launched(r), show(B.outLinkC, r))
  assert.ok(paused(B.outLinkC).some((l) => l.includes('handoff not written')), show(B.outLinkC, r))
})
// The project's handoff a committed link to a link committed in repoB, which reached h1.md committed in repoC and is
// retargeted to h2.md there without a commit.
test('2b7: all true but the middle link of a chain of committed links reaching the handoff, retargeted and uncommitted: paused R10, not launched (SR11)', () => {
  const c = B.chainC = fixture('chain', { tracked: true }); B.chainB = path.join(c.dir, 'repoB'); B.chainCC = path.join(c.dir, 'repoC'); B.chainH = path.join(c.proj, 'docs/handoffs/h.md')
  for (const d of [B.chainB, B.chainCC]) { fs.mkdirSync(d); git(d, 'init', '-q') }
  fs.renameSync(B.chainH, path.join(B.chainCC, 'h1.md')); fs.copyFileSync(path.join(B.chainCC, 'h1.md'), path.join(B.chainCC, 'h2.md')); git(B.chainCC, 'add', '-A'); git(B.chainCC, 'commit', '-q', '-m', 'files')
  fs.symlinkSync('../repoC/h1.md', path.join(B.chainB, 'h.md')); git(B.chainB, 'add', '-A'); git(B.chainB, 'commit', '-q', '-m', 'link')
  fs.symlinkSync(path.join(B.chainB, 'h.md'), B.chainH); git(c.proj, 'add', '-A'); git(c.proj, 'commit', '-q', '-m', 'link')
  fs.rmSync(path.join(B.chainB, 'h.md')); fs.symlinkSync('../repoC/h2.md', path.join(B.chainB, 'h.md'))
  const r = run(c)
  done.add('2b7')
  assert.ok(!launched(r), show(c, r))
  assert.ok(paused(c).some((l) => l.includes('handoff not written')), show(c, r))
})
// The handoff tracked and committed, then marked skip-worktree and modified, which git's status no longer reports.
test("2b8: all true but the handoff, marked skip-worktree and modified after its commit, with git's status empty: paused R10, not launched (SR14)", () => {
  B.hiddenH = fixture('hidden-handoff', { tracked: true }); B.hiddenHPath = path.join(B.hiddenH.proj, 'docs/handoffs/h.md')
  git(B.hiddenH.proj, 'update-index', '--skip-worktree', 'docs/handoffs/h.md'); fs.appendFileSync(B.hiddenHPath, 'unlanded edit\n')
  const st = execFileSync('git', ['-C', B.hiddenH.proj, 'status', '--porcelain'], { encoding: 'utf8', env: genv, ...LIMIT }), r = run(B.hiddenH)
  done.add('2b8')
  assert.equal(st, '')
  assert.ok(!launched(r), show(B.hiddenH, r))
  assert.ok(paused(B.hiddenH).some((l) => l.includes('handoff not written')), show(B.hiddenH, r))
})
test("3b8: without the hook: the skip-worktree handoff's working bytes differ from HEAD's, git tags it S, and it was written after the warning", () => {
  need('2b8')
  const g = (...a) => execFileSync('git', ['-C', B.hiddenH.proj, ...a], { encoding: 'utf8', env: genv, ...LIMIT })
  const warnedAt = JSON.parse(fs.readFileSync(path.join(stateDir(B.hiddenH.session), 'gauge.json'), 'utf8')).warnedAt
  assert.notEqual(fs.readFileSync(B.hiddenHPath, 'utf8'), g('show', 'HEAD:docs/handoffs/h.md'))
  assert.equal(g('ls-files', '-v', '--', 'docs/handoffs/h.md'), 'S docs/handoffs/h.md\n')
  assert.ok(Number.isFinite(warnedAt))
  assert.ok(fs.statSync(B.hiddenHPath).mtimeMs > warnedAt)
})

// One fixture per E8-D7 precondition, that precondition alone false.
const seatUp = (f) => write(path.join(seatsDir(f.session), 'dctr-explore-1.json'), JSON.stringify({ agent: 'dctr-explore-1', paneId: 'w9:p2' }))
const gateLive = (f) => write(path.join(seatsDir(f.session), 'dctr-gate-1.json'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w9:p3', file: path.join(f.dir, 'gate.out') }))
const codexLive = (f) => { write(path.join(f.dir, 'job.json'), JSON.stringify({ status: 'running' })); write(path.join(seatsDir(f.session), 'dctr-codex-1.json'), JSON.stringify({ agent: 'dctr-codex-1', paneId: 'w9:p4', codexJob: path.join(f.dir, 'job.json') })) }
const NEG = [
  ['off', { lines: ['- auto-cycle: off'] }, {}, {}, 'stand', null],
  ['stop file', {}, {}, {}, 'pause', 'stopped by .doctrine/auto-cycle.stop in ', (f) => write(path.join(f.proj, '.doctrine/auto-cycle.stop'), '')],
  ['stop file in the record\'s repo only (Q1)', { sibling: true }, {}, {}, 'pause', 'stopped by .doctrine/auto-cycle.stop in ', (f) => write(path.join(f.recRoot, '.doctrine/auto-cycle.stop'), '')],
  ['Blocked', { state: 'Blocked. Q2 waits on Scott' }, {}, {}, 'pause', 'phase Blocked: State: Blocked. Q2 waits on Scott'],
  ['round alarm with no ruling', { lines: ['- alarm: round fired 2026-09-24T01:00:00Z count 4'] }, {}, {}, 'pause', 'round alarm fired, ruling needed'],
  ['time alarm with no ruling', { lines: ['- alarm: time fired 2026-09-24T01:00:00Z count 1'] }, {}, {}, 'pause', 'time alarm fired, ruling needed'],
  ['question with no answer', { lines: ['- question: Q3 opened 2026-09-24T01:00:00Z which cap?'] }, {}, {}, 'pause', 'open question Q3: which cap?'],
  ['no warned line', { warned: false }, {}, {}, 'none', null],
  ['paused after warned', { lines: ['- auto-cycle paused: question: which way?'] }, {}, {}, 'none', null],
  ['live seat', {}, { background_tasks: undefined }, {}, 'wait', null, seatUp],
  ['gate without its result', {}, {}, {}, 'wait', null, gateLive],
  ['codex job running', {}, {}, {}, 'wait', null, codexLive],
  ['background task', {}, { background_tasks: [{ id: 'b1' }] }, {}, 'wait', null],
  ['session cron (E8-R22)', {}, { session_crons: [{ id: 'c1' }] }, {}, 'wait', null],
  ['not ready', {}, { last_assistant_message: 'Still working.' }, {}, 'wait', null],
  ['handoff before the warning', { handoffAt: T0 - 60000 }, {}, {}, 'pause', 'could not cycle: handoff not written'],
  ['tracked handoff with no backup commit', { tracked: true, commit: false }, {}, {}, 'pause', 'could not cycle: handoff not written'],
  ['tracked handoff committed only before the warning', { tracked: true, commitAt: T0 - 60000 }, {}, {}, 'pause', 'could not cycle: handoff not written'],
  ['contained', {}, {}, { DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'bridge') }, 'pause', 'could not cycle: contained session'],
  ['stop_hook_active', {}, { stop_hook_active: true }, {}, 'pause', 'could not cycle: another Stop hook kept the session running'],
  ['another session in the pane', {}, {}, { SHIM_SESSION: 'someone-else' }, 'pause', 'could not cycle: this pane now runs a different Claude session'],
  ['transcript unreadable at launch', {}, { transcript_path: '/nonexistent/doctrine/t.jsonl' }, {}, 'pause', 'could not type into the pane: the transcript could not be read'],
  ['herdr reports no Claude session (ST2)', {}, {}, { SHIM_NOSESSION: '1' }, 'pause', 'could not type into the pane: herdr could not read the pane'],
  ['R5 after the warned line', { lines: ['- auto-cycle paused: cycle cap 10 reached', '- auto-cycle: on cap 20 tier 60%'] }, {}, {}, 'none', null],
  ['R10 after the warned line', { lines: ['- auto-cycle paused: could not cycle: handoff not written'] }, {}, {}, 'none', null],
  ['R2 still Blocked', { lines: ['- State: Blocked. waits', '- auto-cycle paused: phase Blocked: State: Blocked. waits'] }, {}, {}, 'none', null],
  ['R3 with no ruling yet', { lines: ['- alarm: round fired 2026-09-24T01:00:00Z count 4', '- auto-cycle paused: round alarm fired, ruling needed'] }, {}, {}, 'none', null],
  ['R4 unanswered', { lines: ['- question: Q5 opened 2026-09-24T01:00:00Z which?', '- auto-cycle paused: open question Q5: which?'] }, {}, {}, 'none', null],
  ['an unreadable seat marker', {}, {}, {}, 'wait', null, (f) => write(path.join(seatsDir(f.session), 'dctr-x-1.json'), '{')],
  ['no gauge latch, so no warning time', { latch: false }, {}, {}, 'pause', 'could not cycle: handoff not written'],
  ['a .git directory missing HEAD', { noHead: true }, {}, {}, 'pause', 'could not cycle: handoff not written'],
  ["another session's warned line only", { warned: false, lines: ['- auto-cycle: warned s-other 60%'] }, {}, {}, 'none', null],
  ['contained, an ordinary turn', { warned: false }, {}, { DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'bridge') }, 'none', null],
]
let negs = null
const neg = (name) => { need('2c'); return negs.find((n) => n.name === name) }
test('2c: each E8-D7 precondition alone false launches no typer and exits 0; the pausing ones write exactly their paused line, the rest only the paused lines their record already held', () => {
  negs = NEG.map(([name, opts, more, env, want, reason, pre]) => {
    const f = fixture(`neg-${name.replace(/[^a-z0-9]+/gi, '-')}`, opts)
    pre?.(f)
    return { name, opts, f, r: run(f, more, env), want, reason }
  })
  done.add('2c')
  for (const { name, opts, f, r, want, reason } of rows(negs)) {
    assert.ok(!launched(r), `${name}: ${show(f, r)}`)
    assert.equal(r.code, 0, `${name}: ${show(f, r)}`)
    const p = paused(f)
    if (want === 'pause') {
      assert.equal(p.length, 1, `${name}: ${show(f, r)}`)
      assert.ok(p[0].startsWith(`- auto-cycle paused: ${reason}`), `${name}: ${show(f, r)}`)
    } else {
      assert.equal(p.length, (opts.lines || []).filter((l) => l.startsWith('- auto-cycle paused')).length, `${name}: ${show(f, r)}`)
      assert.ok(!(!reason && name.startsWith('R') && r.msg.includes(LAUNCH_MESSAGE)), `${name}: ${show(f, r)}`)
    }
  }
})
let pb = null
test("2c2: a paused line before this session's warned line does not hold the cycle back: launched, the one old paused line alone", () => {
  pb = fixture('paused-before-warned', { warned: false, lines: ['- auto-cycle paused: question: old', '- auto-cycle: warned s-paused-before-warned 60%'] })
  const r = run(pb)
  done.add('2c2')
  assert.ok(launched(r), show(pb, r))
  assert.equal(paused(pb).length, 1)
})
test('2c3: contained, an ordinary turn with auto-cycle active: no autocycle token, no herdr call at all, nothing printed', () => {
  const c = neg('contained, an ordinary turn')
  assert.deepStrictEqual(calls(c.f), [])
  assert.equal(c.r.out, '')
})
test('2d: no negative fixture reads the pane from herdr except the three that reach the pane session check, which read it once (E8-D7)', () => {
  need('2c')
  for (const { name, f } of negs) assert.equal(reads(f), ['another session in the pane', 'herdr reports no Claude session (ST2)', 'transcript unreadable at launch'].includes(name) ? 1 : 0, name)
})
test('2e: contained: the paused line is written, the pane message printed, and herdr called zero times (E8-D26)', () => {
  const c = neg('contained')
  assert.deepStrictEqual(calls(c.f), [])
  assert.equal(c.r.msg, 'doctrine auto-cycle paused: could not cycle: contained session. /clear and type resume by hand')
})
test('2f: auto-cycle off: it stands down with a reason on stderr, prints nothing and calls no herdr', () => {
  const sd = neg('off')
  assert.equal(sd.r.out, '')
  assert.match(sd.r.err, /auto-cycle skipped — auto-cycle is off/)
  assert.deepStrictEqual(calls(sd.f), [])
})
// E8-D16: the pauses leave the state line alone.
test("2g: every paused line leaves the record's last state line as it was (Blocked for the Blocked fixture, Open for the rest), and is not a state line (E8-D16)", () => {
  need('2c')
  for (const { f, name } of negs.filter((n) => n.want === 'pause')) assert.equal(parseRecord(fs.readFileSync(f.record, 'utf8')).state.raw, name === 'Blocked' ? '- State: Blocked. Q2 waits on Scott' : '- State: Open', name)
})

// E8-D16, Q-B: the ambiguous-first-action pause is written by the agent from doctrine-resume's template, so no hook
// fixture writes it. The template is read verbatim from the skill, instantiated, and put to each reader over an Open and
// a Blocked record. The control is the same template written as a state line, which status must then read differently: 3a18.
const TEMPLATE = /`(- auto-cycle paused: first action ambiguous: <[^>`]+>)`/.exec(fs.readFileSync(path.join(import.meta.dirname, '..', 'plugins', 'doctrine', 'skills', 'doctrine-resume', 'SKILL.md'), 'utf8'))?.[1] ?? null
const SECTION5 = 'Run node --test test/limiter.test.js and record its result.'
const projectCli = path.join(import.meta.dirname, 'dctr-project.mjs')
const openRecords = (root) => {
  const out = checked(spawnSync(process.execPath, [projectCli, 'status', root], { encoding: 'utf8', env: { ...callerEnv, HERDR_ENV: '' }, ...LIMIT }), 'dctr-project status').stdout.split('\n')
  const i = out.findIndex((l) => l.startsWith('open records'))
  return i < 0 ? null : out.slice(i + 1, out.findIndex((l, j) => j > i && !l.startsWith('  '))).join('\n')
}
/** Every reader's view of `template` instantiated and appended to an Open and a Blocked record. */
const firstActionPause = (template, tag) => ['- State: Open', '- State: Blocked. Q2 waits on Scott'].map((stateLine, k) => {
  const root = path.join(tmp, `first-action-${tag}-${k}`), file = path.join(root, 'records', 'phase.md')
  write(path.join(root, 'docs', 'PROJECT.md'), '# P\n\nState: Ruled\nRecords: records\n')
  const base = ['# e8 phase', stateLine, '- auto-cycle: on cap 10 tier 60%', '- auto-cycle: cycle 1 tree 9f2c1ab'].join('\n') + '\n'
  write(file, base)
  const before = openRecords(root)
  const line = template.replace(/<[^>]+>/, SECTION5)
  fs.appendFileSync(file, line + '\n')
  const es = parseRecord(fs.readFileSync(file, 'utf8')).entries, last = es.at(-1), standing = standingPauses(es)
  return {
    line, before, after: openRecords(root),
    paused: last?.kind === 'auto-cycle' && last.sub === 'paused' && last.reason === `first action ambiguous: ${SECTION5}`,
    standing: standing.length === 1 && standing[0].line === last.line,
    action: standing.length === 1 && pauseAction(standing[0].reason) === 'answer in the pane' && pauseActionAt(standing[0], es) === 'answer in the pane',
  }
})
test("2g2: doctrine-resume's ambiguous-first-action template, instantiated: parsed as a paused line, status lists the Open and the Blocked phase as before, and it stands as a pause whose action is an answer in the pane (E8-D16, Q-B)", () => {
  assert.ok(TEMPLATE, 'no template in the resume skill')
  for (const x of firstActionPause(TEMPLATE, 'template')) {
    assert.equal(x.paused, true, JSON.stringify(x))
    assert.equal(x.standing, true, JSON.stringify(x))
    assert.equal(x.action, true, JSON.stringify(x))
    assert.ok(x.before, JSON.stringify(x))
    assert.equal(x.after, x.before, JSON.stringify(x))
  }
})

// RT2-B1: an empty session string is no session.
test('2c18: herdr answering the Stop with an empty session string: the one paused line is R17 as a failed lookup, never R12, no typer launched, the pane read once (RT2-B1)', () => {
  const e = fixture('empty-session')
  const r = run(e, {}, { SHIM_SESSION: '' })
  assert.deepStrictEqual(paused(e), ['- auto-cycle paused: could not type into the pane: herdr could not read the pane'])
  assert.ok(!launched(r), r.msg)
  assert.equal(reads(e), 1)
  assert.equal(fs.existsSync(e.stubLog), false)
})

// E8-D26: three stop reasons alert once each.
test('2h: the Blocked, round alarm and early handoff fixtures each make one report-metadata call with the paused token, source and 24 h TTL, one notification, the pane message, and no dctr-token call (E8-D26)', () => {
  for (const n of ['Blocked', 'round alarm with no ruling', 'handoff before the warning']) {
    const { f, r } = neg(n)
    const m = metas(f), t = toasts(f), p = paused(f)[0].slice('- auto-cycle paused: '.length)
    assert.equal(m.length, 1, `${n}: ${show(f, r)}`)
    assert.equal(t.length, 1, `${n}: ${show(f, r)}`)
    assert.equal(m[0].join(' '), `pane report-metadata w9:p1 --source custom:autocycle --token autocycle=${pausedToken(p)} --ttl-ms 86400000`, n)
    assert.deepStrictEqual(t[0], ['notification', 'show', 'proj e8-fixture: doctrine auto-cycle paused', '--body', `${p}. ${pauseAction(p)}`, '--sound', 'request'], n)
    assert.equal(r.msg, `doctrine auto-cycle paused: ${p}. ${pauseAction(p)}`, n)
    assert.ok(!calls(f).some((c) => c.includes('custom:doctrine')), n)
  }
})
test('2i: a second Stop, and a later session, write no second paused line and never alert the same line again (E8-D18, F2)', () => {
  const blk = neg('Blocked')
  const again = run(blk.f)
  const other = run(blk.f, { session_id: 's-another' })
  assert.equal(paused(blk.f).length, 1, show(blk.f, again))
  assert.equal(toasts(blk.f).length, 1)
  assert.equal(again.msg, '')
  assert.equal(other.msg, '')
})
// B3: a paused line the agent wrote is alerted too, with its written form.
test('2j: a paused line the agent wrote is alerted once, naming its reason and its action, with one toast and one token (B3, E8-D19, S4-1)', () => {
  const agent = neg('paused after warned')
  assert.equal(agent.r.msg, 'doctrine auto-cycle paused: question: which way?. answer in the pane, then /clear and type resume')
  assert.equal(toasts(agent.f)[0]?.[4], 'question: which way?. answer in the pane, then /clear and type resume')
  assert.equal(toasts(agent.f).length, 1)
  assert.equal(metas(agent.f).length, 1)
})

// E15-SK1 end to end: S warned, its R8 written, then a submitted prompt and a Stop not ending ready waits (step 3
// passed); the twin with no prompt between is held by step 3.
const sk1Decided = (f) => { try { return /Stop auto-cycle Stop decided (.*)$/m.exec(fs.readFileSync(path.join(stateDir(f.session), 'hook.log'), 'utf8'))?.[1] ?? null } catch { return null } }
const R8Line = (s) => `- auto-cycle paused: session idle, waiting for you [session ${s}]`
let sk1Turn = null, sk1Held = null
test("2p3: a warned session whose R8 line precedes a submitted prompt: its Stop not ending ready decides wait; with no prompt between, step 3 decides none (E15-SK1)", () => {
  sk1Turn = fixture('sk1-r8-turn', { lines: [R8Line('s-sk1-r8-turn')] }); sk1Held = fixture('sk1-r8-held', { lines: [R8Line('s-sk1-r8-held')] })
  run(sk1Turn, { hook_event_name: 'UserPromptSubmit', prompt: 'go on' }); run(sk1Turn, { last_assistant_message: 'Working on it.' }); run(sk1Held, { last_assistant_message: 'Working on it.' })
  done.add('2p3')
  assert.match(sk1Decided(sk1Turn) || '', /^wait: /)
  assert.match(sk1Decided(sk1Held) || '', /^none: an unresolved paused line follows this session's warned line$/)
})
test("3p4: without the hook: each SK1 hook fixture carries its session's warned line and, on the next line, an R8 line tagged that session", () => {
  need('2p3')
  for (const f of [sk1Turn, sk1Held]) {
    const ls = fs.readFileSync(f.record, 'utf8').split('\n'), i = ls.indexOf(`- auto-cycle: warned ${f.session} 60%`)
    assert.ok(i > 0, f.name)
    assert.equal(ls[i + 1], `- auto-cycle paused: session idle, waiting for you [session ${f.session}]`)
  }
})

const RDY = '- auto-cycle: ready'
const R2L = ['- State: Blocked. waits', '- auto-cycle paused: phase Blocked: State: Blocked. waits']
const R3L = ['- alarm: time fired 2026-09-24T01:00:00Z count 1', '- auto-cycle paused: time alarm fired, ruling needed']
const R4L = ['- question: Q5 opened 2026-09-24T01:00:00Z which?', '- auto-cycle paused: open question Q5: which?']
let resolved = null
test('2c4: a resolved R2, R3 or R4 pause after the warned line: the next ready Stop launches and writes no paused line (E8-R25)', () => {
  resolved = [['R2', [...R2L, '- State: Open']], ['R3', [...R3L, '- ruling: R9 2026-09-24T02:00:00Z go']], ['R4', [...R4L, '- question: Q5 answered 2026-09-24T02:00:00Z this']]]
    .map(([n, lines]) => { const f = fixture(`resolved-${n}`, { lines }); return { n, f, r: run(f) } })
  done.add('2c4')
  for (const { n, f, r } of resolved) {
    assert.ok(launched(r), `${n}: ${show(f, r)}`)
    assert.equal(paused(f).length, 1, n)
  }
})
test('2c5: a second alarm of the same kind after a ruled one, and a second Blocked after an unblock, each write a fresh paused line, alert it and show paused (E8-R25, RB2-1)', () => {
  const fresh = fixture('fresh-after-resolved', { lines: [...R3L, '- ruling: R9 2026-09-24T02:00:00Z go', '- alarm: time fired 2026-09-24T03:00:00Z count 2'] })
  const freshR = run(fresh, {}, { HERDR_PANE_ID: 'w9:pfresh' })
  const blk2 = fixture('second-blocked', { lines: [...R2L, '- State: Open', '- State: Blocked. again'] })
  const blk2R = run(blk2, {}, { HERDR_PANE_ID: 'w9:pblk2' })
  assert.deepStrictEqual(paused(fresh), ['- auto-cycle paused: time alarm fired, ruling needed', '- auto-cycle paused: time alarm fired, ruling needed'])
  assert.equal(toasts(fresh).length, 1)
  assert.equal(freshR.msg, 'doctrine auto-cycle paused: time alarm fired, ruling needed. rule in the pane')
  assert.equal(metas(fresh).at(-1)?.[6], 'autocycle=auto-cycle paused·time alarm fired, ruling needed')
  assert.equal(paused(blk2).at(-1), '- auto-cycle paused: phase Blocked: State: Blocked. again', show(blk2, blk2R))
  assert.equal(paused(blk2).length, 2)
  assert.equal(toasts(blk2).length, 1)
  assert.equal(metas(blk2).at(-1)?.[6], `autocycle=${pausedToken('phase Blocked: State: Blocked. again')}`)
})
// RB2-3: a pause the ready line follows still holds step 3, is alerted, and keeps the token paused.
let hidden = null
test("2c8: R10, R7 or the skills' question pause followed by the ready line: step 3 decides none, the pane message prints, the toast is raised and the token reads paused (RB2-3)", () => {
  hidden = [['R10', '- auto-cycle paused: could not cycle: handoff not written'], ['R7', '- auto-cycle paused: waiting for your permission approval'], ['question', '- auto-cycle paused: question: which way?']]
    .map(([n, line]) => { const f = fixture(`ready-after-${n}`, { lines: [line, RDY] }); return { n, line, f, r: run(f, {}, { HERDR_PANE_ID: `w9:pready${n}` }) } })
  done.add('2c8')
  for (const { n, f, r, line } of hidden) {
    const reason = line.slice('- auto-cycle paused: '.length)
    assert.ok(!launched(r), `${n}: ${show(f, r)}`)
    assert.equal(paused(f).length, 1, n)
    assert.equal(toasts(f).length, 1, n)
    assert.equal(r.msg, pauseMessage(reason, n === 'question' ? 'answer in the pane, then /clear and type resume' : undefined), n)
    assert.equal(metas(f).at(-1)?.[6], `autocycle=${pausedToken(reason)}`, n)
  }
})

// Clause 1r: the pause model's consumers, enumerated (E8-R25, E8-R27, RB4-1, RB4-2). Every sequence of up to ENUM_LEN record
// lines drawn from ENUM_LINES, after a head of `State: Open` and an on line, with no session start recorded or one
// recorded after the head's first sequence line or its second. For each, with S = standingPauses:
//   a. for each candidate pause differing from every pause in S, the dedup (pauseStands) lets it be written, and the
//      line it writes stands at once, so it is alerted and the token names it (E8-R27); the idle pause R8 only when S
//      is empty (E8-R28);
//   b. for each candidate the same as a pause in S, the dedup refuses it, and R8 while S holds any pause (E8-R28);
//   c. on a record whose last on/off line is off or whose last state line is not Open or Blocked, the typer, the one
//      writer that runs past the hooks' stand-downs, never pauses at any stage, a stop file present (RB4-1);
//   d. the consumers agree on S: the token reads paused iff S is non-empty and then names S's last line, step 3
//      (pausedAfterWarned) refuses whenever a pause in S follows this session's warned line, and a skills' question
//      in S asks for a /clear exactly when it stands after this session's warned line (RB5-1).
// "The same pause" is decided here from each line's own tag, never by samePause. Pure, about 8 s.
test('1r: the pause model enumerated over every sequence of up to 4 record lines with each of up to three session-start settings (none recorded, or a start at line 3 or 4): a different pause is written and stands, the same pause is not, the idle pause only when none stands, the typer never pauses an off or closed record, and the token, step 3 and the question\'s action agree with the standing set (E8-R25, E8-R27, E8-R28, RB4-1, RB4-2, RB5-1)', () => {
  const ENUM_LEN = 4
  const ENUM_LINES = [
    ['on', '- auto-cycle: on cap 10 tier 60%'], ['off', '- auto-cycle: off'], ['warned', '- auto-cycle: warned s1 60%'],
    ['cycle', '- auto-cycle: cycle 1 tree aa'], ['ready', '- auto-cycle: ready'],
    ['R1', '- auto-cycle paused: stopped by .doctrine/auto-cycle.stop in /w/p'], ['R2', '- auto-cycle paused: phase Blocked: State: Blocked. waits'],
    ['R4', '- auto-cycle paused: open question Q5: which?'], ['R7', '- auto-cycle paused: waiting for your permission approval'],
    ['R9', '- auto-cycle paused: Claude API error: overloaded'], ['R14', '- auto-cycle paused: cleared, but the new session did not start doctrine'],
    ['q:which way?', '- auto-cycle paused: question: which way?'], ['R3', '- auto-cycle paused: round alarm fired, ruling needed'],
    ['alarm', '- alarm: round fired 2026-09-24T01:00:00Z count 4'],
    ['open', '- State: Open'], ['blocked', '- State: Blocked. waits'], ['exited', '- State: Exited.'],
    ['ruling', '- ruling: R9 2026-09-24T02:00:00Z go'], ['answered', '- question: Q5 answered 2026-09-24T02:00:00Z this'],
  ]
  const ENUM_CANDS = [
    ['R1', 'stopped by .doctrine/auto-cycle.stop in /w/q'], ['R2', 'phase Blocked: State: Blocked. other'], ['R4', 'open question Q6: and?'],
    ['R7', 'waiting for your permission approval'], ['R8', 'session idle, waiting for you'], ['R9', 'Claude API error: rate_limit'],
    ['R14', 'cleared, but the new session did not start doctrine'], ['q:which way?', 'question: which way?'], ['q:other?', 'question: other?'],
    ['R3', 'time alarm fired, ruling needed'],
  ]
  const enumParsed = new Map(ENUM_CANDS.map(([, r]) => [r, rec(`- auto-cycle paused: ${r}`)[0]]))
  const tagOf = new Map(ENUM_LINES.map(([t, l]) => [l.replace(/^- auto-cycle paused: /, ''), t]))
  const ENUM_HEAD = ['- State: Open', '- auto-cycle: on cap 10 tier 60%']
  const enumBad = { a: [], b: [], c: [], d: [] }
  let enumCount = 0
  const enumNote = (k, seq, start, what) => { if (enumBad[k].length < 3) enumBad[k].push(`[${seq.map((i) => ENUM_LINES[i][0]).join(', ')}] start ${start}: ${what}`) }
  const enumTyper = { pane: { status: 'idle', focused: false, session: 'old' }, oldSession: 'old', grew: false, restore: { session: 'new', transcript: '/n' }, waited: 0, notIdle: 0, sessionWait: 0, resumes: 0, firstTurn: false, pausedSinceClaim: false }
  for (let len = 1; len <= ENUM_LEN; len++) {
    for (let k = 0; k < ENUM_LINES.length ** len; k++) {
      const seq = []; for (let x = k, j = 0; j < len; j++, x = Math.floor(x / ENUM_LINES.length)) seq.push(x % ENUM_LINES.length)
      const lines = [...ENUM_HEAD, ...seq.map((i) => ENUM_LINES[i][1])]
      const es = rec(...lines)
      for (const start of [0, 3, 4].filter((s) => s <= lines.length)) {
        enumCount++
        const S = standingPauses(es, start), tags = S.map((p) => tagOf.get(p.reason))
        for (const [tag, reason] of ENUM_CANDS) {
          const refused = pauseStands(es, start, reason), same = tag === 'R8' ? tags.length > 0 : tags.includes(tag)
          if (same && !refused) enumNote('b', seq, start, `${reason} written while ${tags.join(', ')} stands`)
          if (!same) {
            if (refused) enumNote('a', seq, start, `${reason} refused while only ${tags.join(', ') || 'nothing'} stands`)
            else if (standingPauses([...es, { ...enumParsed.get(reason), line: lines.length + 1 }], start).at(-1)?.line !== lines.length + 1) enumNote('a', seq, start, `${reason} written but does not stand`)
          }
        }
        const active = autoCycleActive(es, false)
        if (!active) {
          for (const stage of ['clear', 'resume', 'confirm']) {
            const st = typerStep({ ...enumTyper, stage, active, stopRepo: '/w/p' })
            if (st.act === 'pause') enumNote('c', seq, start, `typer at ${stage} pauses: ${st.reason}`)
          }
        }
        const token = autocycleToken(es, start)
        if (S.length ? token !== pausedToken(S.at(-1).reason) : !token.startsWith('auto-cycle on·')) enumNote('d', seq, start, `token ${token} with ${tags.join(', ') || 'nothing'} standing`)
        // RB5-1: a question standing after this session's warned line, with no cycle, on line or session start between,
        // asks for the /clear; any other asks only for an answer.
        for (const p of S.filter((x) => /^question: /.test(x.reason))) {
          const w = es.filter((e) => e.sub === 'warned' && e.line < p.line).at(-1)
          const held = Boolean(w) && w.line > start && !es.some((e) => (e.sub === 'cycle' || e.sub === 'on') && e.line > w.line && e.line < p.line)
          if (pauseActionAt(p, es, start).includes('/clear') !== held) enumNote('d', seq, start, `question at line ${p.line} action ${pauseActionAt(p, es, start)}`)
        }
        const mine = es.filter((e) => e.sub === 'warned' && e.session === 's1').at(-1)
        if (mine && S.some((p) => p.line > mine.line) && !pausedAfterWarned(es, 's1')) enumNote('d', seq, start, `step 3 goes on with ${tags.join(', ')} standing after the warned line`)
      }
    }
  }
  assert.ok(enumCount > 0)
  assert.deepStrictEqual(enumBad, { a: [], b: [], c: [], d: [] })
})

// The manual /clear and resume R10 asks for: the restore hook records the new session's start, then the new session's
// ordinary turn shows the cycle count, and its own permission prompt is written, alerted and shown paused.
const R10P = '- auto-cycle paused: could not cycle: handoff not written'
const R5P = '- auto-cycle paused: cycle cap 10 reached'
let mc = null
test("2c10: after a manual /clear and resume the old R10 no longer stands: the token reads the cycle count, and the new session's permission prompt is written, alerted and shown paused (RB3-2)", () => {
  const restoreHook = path.join(import.meta.dirname, 'dctr-restore.mjs')
  mc = fixture('manual-clear', { lines: [R10P] })
  const mcPane = { HERDR_PANE_ID: 'w9:pmc' }
  const mcOld = run(mc, { last_assistant_message: 'waiting' }, mcPane)
  checked(spawnSync(process.execPath, [restoreHook], { input: JSON.stringify({ hook_event_name: 'SessionStart', source: 'clear', session_id: 's-mc-new', transcript_path: mc.transcript, cwd: mc.proj }), env: { ...baseEnv, ...mcPane }, encoding: 'utf8', ...LIMIT }), 'the restore hook')
  const mcNew = run(mc, { session_id: 's-mc-new', last_assistant_message: 'resumed' }, mcPane)
  const mcPerm = run(mc, { session_id: 's-mc-new', hook_event_name: 'Notification', notification_type: 'permission_prompt' }, mcPane)
  done.add('2c10')
  assert.equal(metas(mc).map((c) => c[6]).join(' | '), `autocycle=${pausedToken('could not cycle: handoff not written')} | autocycle=auto-cycle on·cycle 0 of 10 | autocycle=${pausedToken('waiting for your permission approval')}`)
  assert.equal(paused(mc).at(-1), '- auto-cycle paused: waiting for your permission approval')
  assert.equal(toasts(mc).length, 2)
  assert.equal(mcNew.msg, '')
  assert.equal(mcPerm.msg, 'doctrine auto-cycle paused: waiting for your permission approval. approve or deny in the pane')
  assert.ok(mcOld.msg.includes('handoff not written'), mcOld.msg)
})
// RB4-2: a typer pause written after the /clear and the new session's start (R15) stands in the new session, and the
// new session's own, different pauses are still written, alerted and shown, and the token names the latest.
let rb2 = null
test("2c12: a typer pause standing in the new session does not swallow the new session's permission prompt or API error: each is written, toasted and shown, and the token names it (RB4-2, E8-R27)", () => {
  rb2 = fixture('rb4-2', { lines: [RDY, '- auto-cycle: cycle 1 tree abc'] })
  state.writeSessionStart(rb2.record)
  fs.appendFileSync(rb2.record, '- auto-cycle paused: resume typed twice, no reply from the new session\n')
  const pane = { HERDR_PANE_ID: 'w9:prb42' }
  const perm = run(rb2, { session_id: 's-rb42-new', hook_event_name: 'Notification', notification_type: 'permission_prompt' }, pane)
  const fail = run(rb2, { session_id: 's-rb42-new', hook_event_name: 'StopFailure', error: 'overloaded' }, pane)
  done.add('2c12')
  assert.deepStrictEqual(paused(rb2), ['- auto-cycle paused: resume typed twice, no reply from the new session', '- auto-cycle paused: waiting for your permission approval', '- auto-cycle paused: Claude API error: overloaded'])
  assert.equal(toasts(rb2).length, 3)
  assert.ok(perm.msg.includes('waiting for your permission approval. approve or deny in the pane'), perm.msg)
  assert.equal(fail.msg, 'doctrine auto-cycle paused: Claude API error: overloaded. retry in the pane')
  assert.equal(metas(rb2).at(-1)?.[6], `autocycle=${pausedToken('Claude API error: overloaded')}`)
})
// RB5-1 end to end: a freshly cycled session asks doctrine-resume's drift question before its own warning.
const QP = '- auto-cycle paused: question: Memory is stale — resync it?'
let qpre = null
test('2c13: a question a new session asks before its warning: the pane message and the one toast ask only for an answer (RB5-1)', () => {
  qpre = fixture('qpre-pre-warning', { lines: [RDY, '- auto-cycle: cycle 1 tree abc'] })
  state.writeSessionStart(qpre.record)
  fs.appendFileSync(qpre.record, `${QP}\n`)
  const r = run(qpre, { session_id: 's-qpre-new', last_assistant_message: 'Memory is stale — resync it?' }, { HERDR_PANE_ID: 'w9:pq1' })
  done.add('2c13')
  assert.equal(r.msg, 'doctrine auto-cycle paused: question: Memory is stale — resync it?. answer in the pane')
  assert.equal(toasts(qpre).length, 1)
  assert.equal(toasts(qpre)[0][4], 'question: Memory is stale — resync it?. answer in the pane')
})
test('2c11: R5 followed by the new on line its action asks for no longer stands: the token reads the cycle count of the new cap, and nothing is shown or toasted (RB3-2)', () => {
  const r5 = fixture('r5-new-on-line', { lines: [R5P, '- auto-cycle: on cap 20 tier 60%'] })
  const r = run(r5, { last_assistant_message: 'working' }, { HERDR_PANE_ID: 'w9:pr5' })
  assert.equal(metas(r5).at(-1)?.[6], 'autocycle=auto-cycle on·cycle 0 of 20')
  assert.equal(r.msg, '')
  assert.equal(toasts(r5).length, 0)
})
test('2c6: once the pause resolves, the next event republishes the on token though the paused line is still the latest auto-cycle line (E8-R25)', () => {
  const tokR = fixture('token-resolved', { warned: false, lines: R2L.slice(0, 1) })
  const go = () => run(tokR, { last_assistant_message: 'working' }, { HERDR_PANE_ID: 'w9:pres' })
  go()
  fs.appendFileSync(tokR.record, '- State: Open\n'); go()
  assert.deepStrictEqual(metas(tokR).map((c) => c[6]), ['autocycle=auto-cycle paused·phase Blocked: State: Blocked. waits', 'autocycle=auto-cycle on·cycle 0 of 10'])
})

// RB2-2, RB3-1: the claim is single use per record state, keyed by the record's latest auto-cycle line.
const keyOf = (f) => claimKey(parseRecord(fs.readFileSync(f.record, 'utf8')).entries, f.session)
const stubLog = (f) => (fs.existsSync(f.stubLog) ? fs.readFileSync(f.stubLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [])
const waitStub = async (f, n) => { for (const end = Date.now() + 30000; Date.now() < end && stubLog(f).length < n; ) await new Promise((r) => setTimeout(r, 50)) }
const CL = {}
test("2c9: a used claim holds its own record state only: after a typer abort and a resolved R4, a ready turn with no new record ready line launches under the paused line's key; one record state launches once (RB2-2, RB3-1)", async () => {
  need('1l')
  const cl = CL.cl = fixture('claim-per-ready', { lines: [RDY] })
  CL.firstKey = keyOf(cl)
  write(claimFile(cl.session, CL.firstKey), JSON.stringify({ pid: deadPid, pane: 'w9:p1' }))
  const clUsed = run(cl)
  fs.appendFileSync(cl.record, `${R4L.join('\n')}\n- question: Q5 answered 2026-09-24T02:00:00Z this\n`)
  const clNew = run(cl)
  CL.pausedLine = parseRecord(fs.readFileSync(cl.record, 'utf8')).entries.filter((e) => e.sub === 'paused').at(-1).line
  await waitStub(cl, 1)
  const tw = fixture('same-ready-twice', { lines: [RDY] })
  const tw1 = run(tw)
  await waitStub(tw, 1)
  const tw2 = run(tw)
  done.add('2c9')
  assert.ok(!launched(clUsed), show(cl, clUsed))
  assert.ok(launched(clNew), show(cl, clNew))
  assert.equal(stubLog(cl).length, 1)
  assert.equal(stubLog(cl)[0].keyLine, CL.pausedLine)
  assert.ok(CL.pausedLine > CL.firstKey)
  assert.ok(launched(tw1), show(tw, tw1))
  assert.ok(!launched(tw2), show(tw, tw2))
  assert.equal(stubLog(tw).length, 1)
  assert.equal(fs.existsSync(claimFile(tw.session, keyOf(tw))), true)
})
// EP13-B1: another session's tagged event pause, written while this session's typer waits, holds nothing, so it must
// not make a new claim key either.
test("2c9b: another session's tagged idle pause after this session's typer launched keeps the claim key, so a second ready Stop launches no second typer (EP13-B1)", async () => {
  const tf = fixture('same-ready-foreign', { lines: [RDY] })
  const tf1 = run(tf)
  await waitStub(tf, 1)
  const tfKey = keyOf(tf)
  fs.appendFileSync(tf.record, '- auto-cycle paused: session idle, waiting for you [session s-lane]\n')
  const tf2 = run(tf)
  assert.ok(launched(tf1), show(tf, tf1))
  assert.ok(!launched(tf2), show(tf, tf2))
  assert.equal(stubLog(tf).length, 1)
  assert.equal(keyOf(tf), tfKey)
})
// SP1: a pause the detached typer wrote gets its toast from the typer and its pane message from the next hook event.
test('2c7: a typer pause (R15) prints its pane message at the next Notification, once; the toast is not raised again (SP1, E8-R23)', () => {
  const sp1 = fixture('typer-pause', { lines: ['- auto-cycle paused: resume typed twice, no reply from the new session'] })
  state.alertPaused({ recordPath: sp1.record, repo: 'proj', phase: 'e8-fixture', paneId: null })
  const a = run(sp1, { hook_event_name: 'Notification', notification_type: 'idle_prompt' })
  const b = run(sp1, { hook_event_name: 'Notification', notification_type: 'idle_prompt' })
  assert.equal(a.msg, 'doctrine auto-cycle paused: resume typed twice, no reply from the new session. check the pane')
  assert.equal(b.msg, '')
  assert.equal(toasts(sp1).length, 0)
  assert.equal(paused(sp1).length, 1)
})
// B3: the on token, republished only when its value changes; a resolved pause shows on again (LB2). Its own pane, since
// the value last published is tracked per pane and every other fixture shares w9:p1.
test('2k: the autocycle token reads on·cycle while active, is not republished unchanged, shows paused, and shows on again once the pause resolves (B3, LB2)', () => {
  const tok = fixture('token', { warned: false })
  const go = () => run(tok, {}, { HERDR_PANE_ID: 'w9:ptok' })
  go(); go()
  const onCalls1 = metas(tok).length
  fs.appendFileSync(tok.record, '- auto-cycle paused: session idle, waiting for you\n'); go(); go()
  fs.appendFileSync(tok.record, `- auto-cycle: warned ${tok.session} 60%\n- auto-cycle: cycle 3 tree abc\n`); go()
  assert.equal(onCalls1, 1)
  assert.deepStrictEqual(metas(tok).map((c) => c[6]), ['autocycle=auto-cycle on·cycle 0 of 10', 'autocycle=auto-cycle paused·session idle, waiting for you', 'autocycle=auto-cycle on·cycle 3 of 10'])
})

// E8-D17 end to end: the cap and no progress, with real tree hashes.
const cyc = (n, h) => `- auto-cycle: cycle ${n} tree ${h}`
const backupWave = '- wave: 2026-09-24T01:00:00Z seat r1 handle h1 via doctrine-backup'
const PR = {}
test('2l: the cap pauses with R5, two cycles of bookkeeping over an unchanged tree pause with R6, a new edit launches (E8-D17)', () => {
  PR.capF = fixture('cap', { lines: [cyc(10, 'aa')] }); const capR = run(PR.capF)
  PR.npF = fixture('no-progress')
  PR.hNow = treeHash([PR.npF.proj], EX)
  fs.appendFileSync(PR.npF.record, `${cyc(1, PR.hNow)}\n${backupWave}\n${cyc(2, PR.hNow)}\n${backupWave}\n`)
  const npR = run(PR.npF)
  PR.pgF = fixture('progress')
  const hOld = treeHash([PR.pgF.proj], EX)
  fs.appendFileSync(PR.pgF.record, `${cyc(1, hOld)}\n${cyc(2, hOld)}\n`)
  write(path.join(PR.pgF.proj, 'src.txt'), 'edited\n')
  const pgR = run(PR.pgF)
  done.add('2l')
  assert.deepStrictEqual(paused(PR.capF), ['- auto-cycle paused: cycle cap 10 reached'])
  assert.ok(!launched(capR), show(PR.capF, capR))
  assert.deepStrictEqual(paused(PR.npF), ['- auto-cycle paused: no progress in 2 cycles'])
  assert.ok(!launched(npR), show(PR.npF, npR))
  assert.ok(launched(pgR), show(PR.pgF, pgR))
})
// ST1: end to end over a tracked repo, each excluded path changed and committed between cycles: no progress. The same
// with a file named run-state that is not the record's is progress (SP4).
function bookkeeping(name, extra) {
  const f = fixture(name, { tracked: true })
  const h = treeHash([f.proj], (r) => treeExcludes(f.record, r))
  fs.appendFileSync(f.record, `${cyc(1, h)}\n${cyc(2, h)}\n`)
  write(path.join(f.proj, 'SESSION_MEMORY.md'), '# Session memory\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md | state: open\nmore\n')
  write(path.join(f.proj, 'docs/handoffs/h0.md'), 'an older handoff moved in\n')
  write(path.join(f.proj, '.doctrine/auto-cycle.note'), 'x')
  write(path.join(f.proj, '.doctrine/records/r-run-state.md'), 'counters')
  extra?.(f)
  git(f.proj, 'add', '-A'); git(f.proj, 'commit', '-q', '-m', 'docs(session): backup')
  return { f, h, r: run(f) }
}
let bk = null, bkWork = null
test('2l2: a tracked repo whose memory file, handoffs, auto-cycle files, record and run-state file changed and were committed shows no progress (R6); a file named run-state elsewhere is progress (ST1, SP4)', () => {
  bk = bookkeeping('bookkeeping-tracked')
  bkWork = bookkeeping('run-state-elsewhere', (f) => write(path.join(f.proj, 'notes/run-state.md'), 'real work'))
  done.add('2l2')
  assert.deepStrictEqual(paused(bk.f), ['- auto-cycle paused: no progress in 2 cycles'])
  assert.ok(!launched(bk.r), show(bk.f, bk.r))
  assert.ok(launched(bkWork.r), show(bkWork.f, bkWork.r))
  assert.equal(paused(bkWork.f).length, 0)
})

// Notification and StopFailure (E8-D18).
const note = (f, type, more = {}, env = {}) => run(f, { hook_event_name: 'Notification', notification_type: type, ...more }, env)
const stopFacts = (f, facts) => { fs.mkdirSync(autoCycleDir(), { recursive: true }); fs.writeFileSync(stopFactsFile(f.session), JSON.stringify(facts)) }
let nIdle = null, nStop = null
test('2m: permission_prompt, an unexplained idle_prompt and StopFailure each write their paused line and alert it once (E8-D18)', () => {
  const nPerm = fixture('n-perm'); note(nPerm, 'permission_prompt')
  nIdle = fixture('n-idle'); stopFacts(nIdle, { backgroundEmpty: true, cronsEmpty: true, ready: false }); note(nIdle, 'idle_prompt')
  const nFail = fixture('n-fail'); run(nFail, { hook_event_name: 'StopFailure', error: 'rate_limit', error_details: 'x' })
  done.add('2m')
  assert.deepStrictEqual(paused(nPerm), ['- auto-cycle paused: waiting for your permission approval'])
  assert.deepStrictEqual(paused(nIdle), ['- auto-cycle paused: session idle, waiting for you'])
  assert.deepStrictEqual(paused(nFail), ['- auto-cycle paused: Claude API error: rate_limit'])
  for (const f of [nPerm, nIdle, nFail]) assert.equal(toasts(f).length, 1, f.name)
})
test('2n: permission_prompt, idle_prompt and StopFailure each with auto-cycle off write nothing and call no herdr (E8-D18)', () => {
  const offs = ['permission_prompt', 'idle_prompt', 'StopFailure'].map((t) => {
    const f = fixture(`n-off-${t}`, { lines: ['- auto-cycle: off'] }); stopFacts(f, { backgroundEmpty: true, cronsEmpty: true, ready: false })
    if (t === 'StopFailure') run(f, { hook_event_name: 'StopFailure', error: 'x' }); else note(f, t)
    return f
  })
  // 2n2's fixture, run here where the old file ran it.
  nStop = fixture('n-stop'); write(path.join(nStop.proj, '.doctrine/auto-cycle.stop'), ''); note(nStop, 'permission_prompt')
  done.add('2n')
  for (const f of offs) {
    assert.equal(paused(f).length, 0, f.name)
    assert.deepStrictEqual(calls(f), [], f.name)
  }
})

// E15 Recovery: the limit line (E15-D114, D115, D228, D229, D237). The texts are the 2.1.319 bundle read's, the weekly
// one modelled on them.
const LIMIT_TEXTS = {
  session: "You've hit your session limit · resets 9pm (Asia/Seoul)",
  fiveHour: "You've hit your 5-hour limit · resets 3:30am (Asia/Seoul)",
  weekly: "You've hit your weekly limit · resets Nov 12, 7pm (Asia/Seoul)",
  fable: "You've reached your Fable limit. Run /usage-credits to continue or switch models with /model.",
  server: 'The server had an error while processing your request. Sorry about that!',
}
const NOW = Date.parse('2026-11-09T04:00:00Z') // 13:00 KST
const limitsRun = (f) => path.join(f.dir, 'run')
const limitsOf = (f) => { try { return fs.readFileSync(path.join(limitsRun(f), 'limits.log'), 'utf8').split('\n').filter(Boolean) } catch { return [] } }
const failure = (text, error = 'rate_limit') => ({ hook_event_name: 'StopFailure', error, ...(text === LIMIT_TEXTS.fable ? { error_details: '429 {"type":"error"}' } : {}), last_assistant_message: text })
const laneEnv = (f, nowMs = NOW) => ({ DCTR_ROLE: 'a', DCTR_CALLER: 'a', DCTR_RUN: limitsRun(f), DCTR_NOW_MS: String(nowMs) })
const LM = {}
test("2y: a lane session's StopFailure appends one limits.log line each: account for the session-limit, 5-hour and weekly texts, model for the Fable text, other for a server_error, each naming the role a and the hook clock's time (E15-D114)", () => {
  LM.kindsFx = fixture('limit-kinds')
  for (const k of ['session', 'fiveHour', 'weekly', 'fable']) run(LM.kindsFx, failure(LIMIT_TEXTS[k]), laneEnv(LM.kindsFx))
  run(LM.kindsFx, failure(LIMIT_TEXTS.server, 'server_error'), laneEnv(LM.kindsFx))
  LM.spacedErr = fixture('limit-spaced-error'); run(LM.spacedErr, failure(LIMIT_TEXTS.server, 'bad gateway'), laneEnv(LM.spacedErr))
  LM.kindLines = limitsOf(LM.kindsFx).map((l) => l.split(' '))
  done.add('2y')
  assert.equal(LM.kindLines.length, 5, JSON.stringify(limitsOf(LM.kindsFx)))
  assert.deepStrictEqual(LM.kindLines.map((l) => l[2]), ['account', 'account', 'account', 'model', 'other'])
  for (const l of LM.kindLines) { assert.equal(l[0], new Date(NOW).toISOString()); assert.equal(l[1], 'a') }
})
test("2y2: a model line's field is -, an other line's the payload's error, its spaces written as _ so the line stays four fields (E15-D237)", () => {
  need('2y')
  assert.equal(LM.kindLines[3]?.[3], '-')
  assert.equal(LM.kindLines[4]?.[3], 'server_error')
  for (const l of LM.kindLines) assert.equal(l.length, 4, l.join(' '))
  assert.deepStrictEqual(limitsOf(LM.spacedErr).map((l) => l.split(' ').slice(2)), [['other', 'bad_gateway']])
})
test('2y3: in a lane session whose record is active the StopFailure still writes its R9 paused line beside its limits.log line (E15 Recovery)', () => {
  need('2y')
  assert.ok(paused(LM.kindsFx).length >= 1, show(LM.kindsFx, NO_RUN))
  assert.match(paused(LM.kindsFx)[0], /API error: rate_limit/)
  assert.equal(LM.kindLines.length, 5)
})
const RESETS = [
  ['9pm at 13:00 KST', "You've hit your session limit · resets 9pm (Asia/Seoul)", '2026-11-09T04:00:00Z', '2026-11-09T12:00:00Z'],
  ['9pm at 22:00 KST', "You've hit your session limit · resets 9pm (Asia/Seoul)", '2026-11-09T13:00:00Z', '2026-11-10T12:00:00Z'],
  ['3:30am at 13:00 KST', "You've hit your 5-hour limit · resets 3:30am (Asia/Seoul)", '2026-11-09T04:00:00Z', '2026-11-09T18:30:00Z'],
  ['Nov 12, 7pm on Nov 9', "You've hit your weekly limit · resets Nov 12, 7pm (Asia/Seoul)", '2026-11-09T04:00:00Z', '2026-11-12T10:00:00Z'],
  ['12pm UTC at 13:00 UTC', "You've hit your session limit · resets 12pm (UTC)", '2026-11-09T13:00:00Z', '2026-11-10T12:00:00Z'],
  ['an unparseable time', "You've hit your session limit · resets whenever it likes", '2026-11-09T04:00:00Z', 'unknown'],
  ['1pm at exactly 13:00 KST', "You've hit your session limit · resets 1pm (Asia/Seoul)", '2026-11-09T04:00:00Z', '2026-11-10T04:00:00Z'],
  ['Jan 2, 7pm on Nov 9', "You've hit your weekly limit · resets Jan 2, 7pm (Asia/Seoul)", '2026-11-09T04:00:00Z', '2027-01-02T10:00:00Z'],
  ['1:30am New York in the fall-back hour, its second occurrence', "You've hit your session limit · resets 1:30am (America/New_York)", '2026-11-01T06:15:00Z', '2026-11-01T06:30:00Z'],
  ['Feb 31, a date no year holds', "You've hit your weekly limit · resets Feb 31, 7pm (Asia/Seoul)", '2026-11-09T04:00:00Z', 'unknown'],
  ['1:30am New York before the fall-back hour, its first occurrence', "You've hit your session limit · resets 1:30am (America/New_York)", '2026-11-01T05:15:00Z', '2026-11-01T05:30:00Z'],
  ['2:30am New York, a time the spring-forward gap skips', "You've hit your session limit · resets 2:30am (America/New_York)", '2027-03-14T05:00:00Z', '2027-03-14T07:30:00Z'],
  ['Feb 29 from a year that has none', "You've hit your weekly limit · resets Feb 29, 7pm (UTC)", '2026-11-09T04:00:00Z', '2028-02-29T19:00:00Z'],
  ['13pm, no clock time', "You've hit your session limit · resets 13pm (UTC)", '2026-11-09T04:00:00Z', 'unknown'],
  ['9:75pm, no clock time', "You've hit your session limit · resets 9:75pm (UTC)", '2026-11-09T04:00:00Z', 'unknown'],
  ['a zone Intl does not know', "You've hit your session limit · resets 9pm (Mars/Base)", '2026-11-09T04:00:00Z', 'unknown'],
  // WB21: from a date after Feb 29 2028 the next Feb 29 is four years on.
  ['Feb 29 from after Feb 29 2028, four years on', "You've hit your weekly limit · resets Feb 29, 7pm (UTC)", '2028-03-01T04:00:00Z', '2032-02-29T19:00:00Z'],
  // WB26: Auckland falls back at 03:00 NZDT on 2027-04-04; at 01:30 NZDT the first 02:30 is still in NZDT.
  ['2:30am Auckland before its April fall-back, its first occurrence', "You've hit your session limit · resets 2:30am (Pacific/Auckland)", '2027-04-03T12:30:00Z', '2027-04-03T13:30:00Z'],
]
test('2y4: an account line carries the reset time as ISO UTC: the first occurrence of the stated time in its zone strictly after the StopFailure (the same instant moves a day on), a dated text in the year that puts it after, unknown for a time that does not parse; one line per run (E15-D228)', () => {
  for (const [label, text, now, want] of rows(RESETS)) {
    const f = fixture(`limit-reset-${RESETS.findIndex((x) => x[0] === label)}`)
    run(f, failure(text), laneEnv(f, Date.parse(now)))
    assert.deepStrictEqual(limitsOf(f), [`${new Date(Date.parse(now)).toISOString()} a account ${want}`], label)
  }
})
// WB26: a table over zones with DST, both hemispheres, the 30- and 45-minute offsets among them, and every transition
// in the two years from 2026-11-10: for a stated time at each quarter hour around each transition and a clock before,
// at and after it, the reset time reads the stated wall time in Intl and is the first such instant after the clock, found
// here by walking every quarter hour. A stated time a spring-forward gap skips is passed over when resetTime's answer does
// not read it (its rule is pinned in 2y4); one that does is still compared. Pure, about 5 s.
test('2y9: over twelve zones and each transition in two years (at least 40), resetTime reads the stated wall time in its zone and is its first occurrence after the clock, over at least 1000 cases a gap does not skip (E15-D228)', () => {
  const ZONES = ['America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Australia/Sydney', 'Australia/Adelaide',
    'Pacific/Auckland', 'America/Santiago', 'Australia/Lord_Howe', 'Pacific/Chatham', 'America/St_Johns', 'Asia/Kathmandu']
  const Q = 900000
  const zoneTable = { cases: 0, transitions: 0, gaps: 0, bad: [] }
  for (const zone of ZONES) {
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    const wall = (ms) => { const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, Number(x.value)])); return { day: Date.UTC(p.year, p.month - 1, p.day), min: p.hour * 60 + p.minute } }
    const off = (ms) => { const w = wall(ms); return w.day + w.min * 60000 - ms }
    const from = Date.parse('2026-11-10T00:00:00Z'), to = Date.parse('2028-11-10T00:00:00Z')
    const marks = []
    for (let t = from; t < to; t += 3600000) if (off(t) !== off(t + 3600000)) { let u = t; while (off(u) === off(t)) u += Q; marks.push(u) }
    zoneTable.transitions += marks.length
    if (!marks.length) marks.push(Date.parse('2027-04-04T00:00:00Z'), Date.parse('2027-10-03T00:00:00Z'))
    for (const T of marks) {
      for (const now of [T - 3 * 3600000 + 300000, T - Q + 60000, T + Q + 60000]) {
        for (let k = -8; k <= 8; k++) {
          const target = ((wall(T).min + k * 15) % 1440 + 1440) % 1440, h = Math.floor(target / 60), mi = target % 60
          const text = `You've hit your session limit · resets ${(h % 12) || 12}${mi ? `:${String(mi).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'} (${zone})`
          let want = null, skipped = false
          for (let t = Math.ceil((now - 86400000) / Q) * Q; t < now + 50 * 3600000; t += Q) {
            const a = wall(t - Q), b = wall(t), abs = (w) => w.day / 60000 + w.min
            for (let m = abs(a) + 1; m < abs(b) && abs(b) - abs(a) > 15; m++) if (m % 1440 === target) skipped = true
            if (b.min === target && t > now && want === null) want = t
          }
          const got = resetTime(text, now)
          zoneTable.cases += 1
          const gotMs = Date.parse(got)
          if (skipped && wall(gotMs).min !== target) { zoneTable.gaps += 1; continue }
          if (got !== new Date(want).toISOString().replace(/\.\d{3}Z$/, 'Z') || wall(gotMs).min !== target) zoneTable.bad.push(`${zone} now ${new Date(now).toISOString()} ${h}:${mi} got ${got} want ${new Date(want).toISOString()}`)
        }
      }
    }
  }
  assert.deepStrictEqual(zoneTable.bad.slice(0, 6), [], `${zoneTable.bad.length} bad`)
  assert.ok(zoneTable.transitions >= 40, JSON.stringify(zoneTable))
  assert.ok(zoneTable.cases - zoneTable.gaps >= 1000, JSON.stringify(zoneTable))
})
test('2y5: no StopFailure above writes a reset.txt anywhere under the fixtures (E15-D229)', () => {
  const r = checked(spawnSync('find', [path.join(tmp, 'fx'), '-name', 'reset.txt'], { encoding: 'utf8', env: callerEnv, ...LIMIT }), 'find')
  assert.deepStrictEqual([r.status, r.stdout], [0, ''])
})
// The order and the reach of the limit line: it is in limits.log at the moment the R9 line is appended, and it is
// written with auto-cycle off and with no kickoff chain at all; a run with no role writes none (E15 Recovery).
test('2y7: the limits.log line is already written when the R9 paused line is appended, and it is written with auto-cycle off and with no kickoff chain, where no paused line is (E15 Recovery, D114)', () => {
  const ORDER = path.join(tmp, 'order-probe.mjs'), orderLog = path.join(tmp, 'order.log')
  fs.writeFileSync(ORDER, [
    "import fs from 'node:fs'",
    'const orig = fs.appendFileSync, NL = String.fromCharCode(10)',
    'fs.appendFileSync = function (p, data, ...rest) {',
    "  if (String(p).endsWith('.md') && String(data).includes('auto-cycle paused:')) { let n = 0; try { n = fs.readFileSync(process.env.DCTR_RUN + '/limits.log', 'utf8').split(NL).filter(Boolean).length } catch {} ; orig.call(fs, process.env.ORDER_LOG, 'limits=' + n + NL) }",
    '  return orig.call(fs, p, data, ...rest)',
    '}', ''].join('\n'))
  const orderFx = fixture('limit-order')
  run(orderFx, failure(LIMIT_TEXTS.session), { ...laneEnv(orderFx), NODE_OPTIONS: `--import=${ORDER}`, ORDER_LOG: orderLog })
  const offFx = fixture('limit-off', { lines: ['- auto-cycle: off'] })
  run(offFx, failure(LIMIT_TEXTS.session), laneEnv(offFx))
  const chainless = fixture('limit-chainless'); fs.rmSync(path.join(chainless.proj, 'SESSION_MEMORY.md'))
  run(chainless, failure(LIMIT_TEXTS.session), laneEnv(chainless))
  assert.equal(fs.existsSync(orderLog), true)
  assert.equal(fs.readFileSync(orderLog, 'utf8'), 'limits=1\n')
  assert.equal(paused(orderFx).length, 1)
  assert.equal(limitsOf(offFx).length, 1)
  assert.equal(paused(offFx).length, 0)
  assert.equal(limitsOf(chainless).length, 1)
})
test('2y8: DCTR_RUN set and no DCTR_ROLE: no limits.log (P3)', () => {
  const roleless = fixture('limit-roleless')
  run(roleless, failure(LIMIT_TEXTS.session), { DCTR_RUN: limitsRun(roleless), DCTR_NOW_MS: String(NOW) })
  assert.equal(fs.existsSync(path.join(limitsRun(roleless), 'limits.log')), false)
})
test('2y6: a StopFailure in a session with no DCTR_ROLE and no DCTR_RUN writes no limits.log anywhere, and still writes its R9 paused line (E15-D115)', () => {
  LM.noRunFx = fixture('limit-no-run')
  run(LM.noRunFx, failure(LIMIT_TEXTS.session), { DCTR_NOW_MS: String(NOW) })
  done.add('2y6')
  const stray = checked(spawnSync('find', [tmp, '-name', 'limits.log', '-path', '*limit-no-run*'], { encoding: 'utf8', env: callerEnv, ...LIMIT }), 'find')
  assert.equal(stray.status, 0)
  assert.equal(stray.stdout, '')
  assert.equal(fs.existsSync(path.join(LM.noRunFx.dir, 'run')), false)
  assert.deepStrictEqual(paused(LM.noRunFx), ['- auto-cycle paused: Claude API error: rate_limit'])
})

// The session's permission mode, recorded per pane for the launch files to read when they run.
const PM = { n: 0 }
const pmPane = () => `w9:pm${++PM.n}`
const modeOf = (p) => { try { return fs.readFileSync(state.modeFile(p), 'utf8') } catch { return null } }
const modes = () => { try { return fs.readdirSync(path.dirname(state.modeFile('x'))).filter((n) => n.endsWith('.mode')).sort() } catch { return [] } }
test("2pm: in a main session with no role and no run, each of Stop, UserPromptSubmit, Notification and StopFailure carrying permission_mode bypassPermissions exits 0 and writes its pane's mode file as that one line", () => {
  const events = {
    Stop: {}, UserPromptSubmit: { hook_event_name: 'UserPromptSubmit', prompt: 'go' },
    Notification: { hook_event_name: 'Notification', notification_type: 'idle_prompt' }, StopFailure: failure(LIMIT_TEXTS.server, 'server_error'),
  }
  const perEvent = Object.entries(events).map(([ev, more]) => {
    const f = fixture(`pm-${ev}`), p = pmPane()
    const r = run(f, { ...more, permission_mode: 'bypassPermissions' }, { HERDR_PANE_ID: p })
    return { ev, code: r.code, mode: modeOf(p) }
  })
  assert.deepStrictEqual(perEvent, Object.keys(events).map((ev) => ({ ev, code: 0, mode: 'bypassPermissions\n' })))
})
test('2pm2: a later event carrying permission_mode default replaces bypassPermissions: the file holds the latest mode', () => {
  const latest = fixture('pm-latest'), lp = pmPane()
  run(latest, { permission_mode: 'bypassPermissions' }, { HERDR_PANE_ID: lp })
  const afterBypass = modeOf(lp)
  run(latest, { hook_event_name: 'UserPromptSubmit', prompt: 'go', permission_mode: 'default' }, { HERDR_PANE_ID: lp })
  assert.deepStrictEqual([afterBypass, modeOf(lp)], ['bypassPermissions\n', 'default\n'])
})
test('2pm3: the mode is written with auto-cycle off and no role, with no kickoff chain in a lane, and with an Exited record in an orchestrator, each Stop exiting 0 and standing down after it', () => {
  PM.off = fixture('pm-off', { lines: ['- auto-cycle: off'] }); PM.chainless = fixture('pm-chainless'); PM.exited = fixture('pm-exited', { state: 'Exited' })
  fs.rmSync(path.join(PM.chainless.proj, 'SESSION_MEMORY.md'))
  const orchEnv = (f) => ({ DCTR_ROLE: 'orchestrator', DCTR_CALLER: 'orchestrator', DCTR_RUN: limitsRun(f), DCTR_NOW_MS: String(NOW) })
  const standing = [[PM.off, {}], [PM.chainless, laneEnv(PM.chainless)], [PM.exited, orchEnv(PM.exited)]].map(([f, env]) => {
    const p = pmPane()
    return { name: f.name, r: run(f, { permission_mode: 'bypassPermissions' }, { ...env, HERDR_PANE_ID: p }), mode: modeOf(p) }
  })
  done.add('2pm3')
  for (const s of standing) {
    assert.equal(s.r.code, 0, s.name)
    assert.match(s.r.err, /auto-cycle skipped/, s.name)
    assert.equal(s.mode, 'bypassPermissions\n', s.name)
  }
})
test("2pm4: a subagent's event carrying bypassPermissions writes no mode file, the hook having stood down on the subagent with exit 0", () => {
  PM.seat = fixture('pm-seat'); const sp = PM.sp = pmPane()
  const seat = run(PM.seat, { agent_id: 'seat-1', permission_mode: 'bypassPermissions' }, { HERDR_PANE_ID: sp })
  done.add('2pm4')
  assert.equal(seat.code, 0)
  assert.match(seat.err, /a subagent event/)
  assert.equal(modeOf(sp), null)
})
test('2pm5: a main session with an empty HERDR_PANE_ID carrying bypassPermissions exits 0 and writes no mode file', () => {
  const f = fixture('pm-nopane'), before = modes()
  const np = run(f, { permission_mode: 'bypassPermissions' }, { HERDR_PANE_ID: '' })
  assert.equal(np.code, 0)
  assert.deepStrictEqual(modes(), before)
})
test('2pm6: an event carrying no permission_mode writes no mode file', () => {
  PM.none = fixture('pm-none'); const p = pmPane()
  run(PM.none, {}, { HERDR_PANE_ID: p })
  done.add('2pm6')
  assert.equal(modeOf(p), null)
})
// E20-R51: the session id beside the mode file, keyed the same way, written whether or not the event carries a mode.
const sessionOf = (p) => { try { return fs.readFileSync(sessionFileOf(p), 'utf8') } catch { return null } }
test("2pm11: in herdr-core terminal t17 with the leaked HERDR_* (pane id w2Z:p1), an event carrying no permission_mode exits 0 and writes t17's session file holding the payload's session id as its one line, and none for the leaked pane id", () => {
  // Earlier tests ran events in t17, which leave its session file, so it is removed first.
  fs.rmSync(sessionFileOf(CORE.HC_TERMINAL_ID), { force: true })
  PM.coreSess = fixture('pm-core-session'); PM.sessBefore = [sessionOf(CORE.HC_TERMINAL_ID), sessionOf(CORE.HERDR_PANE_ID)]
  const ps = run(PM.coreSess, {}, CORE)
  done.add('2pm11')
  assert.equal(ps.code, 0)
  assert.equal(sessionOf(CORE.HC_TERMINAL_ID), `${PM.coreSess.session}\n`)
  assert.equal(sessionOf(CORE.HERDR_PANE_ID), null)
})
test("3pm11: without the hook: before the 2pm11 event neither t17 nor the leaked pane id had a session file, the payload carries a non-empty session_id and no permission_mode, and t17's session file is its mode file's path ending .session", () => {
  need('2pm11')
  const sent = payload(PM.coreSess)
  assert.deepStrictEqual(PM.sessBefore, [null, null])
  assert.equal(typeof sent.session_id, 'string')
  assert.notEqual(sent.session_id, '')
  assert.equal('permission_mode' in sent, false)
  assert.equal(sessionFileOf(CORE.HC_TERMINAL_ID), state.modeFile(CORE.HC_TERMINAL_ID).replace(/\.mode$/, '.session'))
})
test("2pm12: the subagent's event of 2pm4, in herdr TUI pane w9:pm<n>, wrote no session file either", () => {
  need('2pm4')
  assert.equal(sessionOf(PM.sp), null)
})
// E20-R50: herdr-core keys the mode file on the terminal (sessionPane), so a lane launched from it reads its mode.
test("2pm10: in herdr-core terminal t17 with the leaked HERDR_* (pane id w2Z:p1), an event carrying bypassPermissions exits 0 and writes t17's mode file holding the mode, and none for the leaked pane id", () => {
  const f = fixture('pm-core'); PM.coreBefore = modes()
  const pc = run(f, { permission_mode: 'bypassPermissions' }, CORE)
  done.add('2pm10')
  assert.equal(pc.code, 0)
  assert.equal(modeOf(CORE.HC_TERMINAL_ID), 'bypassPermissions\n')
  assert.equal(modeOf(CORE.HERDR_PANE_ID), null)
})
test('3pm10: without the hook: before the 2pm10 event neither t17 nor the leaked pane id had a mode file', () => {
  need('2pm10')
  assert.equal(PM.coreBefore.includes(path.basename(state.modeFile(CORE.HC_TERMINAL_ID))), false)
  assert.equal(PM.coreBefore.includes(path.basename(state.modeFile(CORE.HERDR_PANE_ID))), false)
})
// A symlink at the pane's mode file path, pointing at a file of its own.
test("2pm7: with a symlink planted at the pane's mode file path, the event exits 0, leaves the link's target byte for byte unchanged and leaves a regular mode file holding the mode", () => {
  const f = fixture('pm-link'), lnp = pmPane(), linkTarget = path.join(f.dir, 'link-target')
  write(linkTarget, 'keep me\n')
  fs.mkdirSync(path.dirname(state.modeFile(lnp)), { recursive: true })
  fs.symlinkSync(linkTarget, state.modeFile(lnp))
  PM.linkedBefore = fs.lstatSync(state.modeFile(lnp)).isSymbolicLink() && fs.readlinkSync(state.modeFile(lnp)) === linkTarget
  const lr = run(f, { permission_mode: 'bypassPermissions' }, { HERDR_PANE_ID: lnp })
  done.add('2pm7')
  const lst = fs.lstatSync(state.modeFile(lnp))
  assert.equal(lr.code, 0, lr.err)
  assert.equal(fs.readFileSync(linkTarget, 'utf8'), 'keep me\n')
  assert.equal(lst.isSymbolicLink(), false)
  assert.equal(lst.isFile(), true)
  assert.equal(modeOf(lnp), 'bypassPermissions\n')
})
test('3pm7: without the hook: before the event the mode file path was a symlink pointing at the target', () => {
  need('2pm7')
  assert.equal(PM.linkedBefore, true)
})
// A config dir that does not exist yet: computing the path makes nothing, a Codex event writes nothing, and the first
// Claude Code event makes the modes directory.
test('2pm8: a Codex event carrying permission_mode, in a herdr pane, exits 0, writes no mode file and creates no config directory, and does not read as a Codex process under Claude Code', () => {
  PM.cxCfg = path.join(tmp, 'config-codex')
  PM.codex = fixture('pm-codex'); const cxp = pmPane(); PM.cxPayload = { transcript_path: path.join(PM.codex.dir, 'rollout-2026-09-28T18-46-00-pm.jsonl'), permission_mode: 'bypassPermissions' }
  const cx = run(PM.codex, PM.cxPayload, { HERDR_PANE_ID: cxp, CLAUDE_CONFIG_DIR: PM.cxCfg, CLAUDE_CODE_SESSION_ID: '' })
  done.add('2pm8')
  assert.equal(cx.code, 0)
  assert.equal(fs.existsSync(PM.cxCfg), false)
  assert.ok(!cx.err.includes('CLAUDE_CODE_SESSION_ID set'), cx.err)
})
test("2pm9: computing a pane's mode file path under a config dir that does not exist creates nothing, and the first event there exits 0 and creates <config dir>/doctrine/modes holding the mode file", () => {
  const ccCfg = path.join(tmp, 'config-first')
  PM.first = fixture('pm-first'); const fp = pmPane()
  const was = process.env.CLAUDE_CONFIG_DIR
  let computed
  try { process.env.CLAUDE_CONFIG_DIR = ccCfg; computed = state.modeFile(fp) } finally { process.env.CLAUDE_CONFIG_DIR = was }
  PM.madeNothing = !fs.existsSync(ccCfg)
  const fr = run(PM.first, { permission_mode: 'bypassPermissions' }, { HERDR_PANE_ID: fp, CLAUDE_CONFIG_DIR: ccCfg })
  done.add('2pm9')
  assert.equal(computed, path.join(ccCfg, 'doctrine', 'modes', `pane-${fp.replace(':', '_')}.mode`))
  assert.equal(PM.madeNothing, true)
  assert.equal(fr.code, 0, fr.err)
  assert.equal(fs.readFileSync(computed, 'utf8'), 'bypassPermissions\n')
})
test('3pm8: without the hook: hostOf reads the 2pm8 payload as Codex and the 2pm9 payload as Claude Code, and neither config dir existed before its event', () => {
  need('2pm8', '2pm9')
  assert.equal(hostOf(payload(PM.codex, PM.cxPayload)), 'codex')
  assert.equal(hostOf(payload(PM.first)), 'claude')
  assert.equal(PM.madeNothing, true)
})
test('3pm: without the hook: every pane id the 2pm tests use has a mode file path of its own, and a pane none used has none; the seat payload carries agent_id; the no-mode payload carries no permission_mode; the off, chainless and Exited fixtures are what 2pm3 says', () => {
  need('2pm3', '2pm4', '2pm6')
  assert.equal(new Set(Array.from({ length: PM.n }, (_, i) => `w9:pm${i + 1}`).map((p) => state.modeFile(p))).size, PM.n)
  assert.ok('agent_id' in payload(PM.seat, { agent_id: 'seat-1' }))
  assert.ok(!('permission_mode' in payload(PM.none)))
  assert.match(fs.readFileSync(PM.off.record, 'utf8'), /- auto-cycle: off/)
  assert.equal(fs.existsSync(path.join(PM.chainless.proj, 'SESSION_MEMORY.md')), false)
  assert.match(fs.readFileSync(PM.exited.record, 'utf8'), /- State: Exited/)
  assert.equal(modeOf('w9:pm-never-used'), null)
})

test('2n2: with the stop file present a Notification writes nothing and calls no herdr: it acts only while auto-cycle is active (B6)', () => {
  need('2n')
  assert.equal(paused(nStop).length, 0, show(nStop, NO_RUN))
  assert.deepStrictEqual(calls(nStop), [])
})
let idleBehind = null
test("2o: idle_prompt writes nothing while a paused line stands that the session has not ended a turn since (R8, R7, R2, R3, R4, the skills' question), while a claim for this pane is held under another session id (F9), while a gate is live, after a ready Stop, or after a Stop with background tasks; behind none it writes R8 (E8-R28)", () => {
  need('2m')
  const iPaused = fixture('i-paused', { lines: ['- auto-cycle paused: session idle, waiting for you'] }); stopFacts(iPaused, { backgroundEmpty: true, cronsEmpty: true, ready: false }); note(iPaused, 'idle_prompt')
  idleBehind = [['R7', ['- auto-cycle paused: waiting for your permission approval']], ['R2', R2L], ['R3', R3L], ['R4', R4L], ['question', ['- auto-cycle paused: question: which way?']]]
    .map(([n, lines]) => { const f = fixture(`i-behind-${n}`, { lines }); stopFacts(f, { backgroundEmpty: true, cronsEmpty: true, ready: false }); note(f, 'idle_prompt', {}, { HERDR_PANE_ID: `w9:pidle${n}` }); return { n, f } })
  const iClaim = fixture('i-claim'); stopFacts(iClaim, { backgroundEmpty: true, cronsEmpty: true, ready: false })
  write(claimFile('s-the-old-session'), JSON.stringify({ pid: process.pid, pane: 'w9:p1', session: 's-the-old-session' })); note(iClaim, 'idle_prompt')
  const claimSeen = paused(iClaim).length
  fs.rmSync(claimFile('s-the-old-session'))
  const iGate = fixture('i-gate'); stopFacts(iGate, { backgroundEmpty: true, cronsEmpty: true, ready: false }); gateLive(iGate); note(iGate, 'idle_prompt')
  const iReady = fixture('i-ready'); stopFacts(iReady, { backgroundEmpty: true, cronsEmpty: true, ready: true }); note(iReady, 'idle_prompt')
  const iBg = fixture('i-bg'); stopFacts(iBg, { backgroundEmpty: false, cronsEmpty: true, ready: false }); note(iBg, 'idle_prompt')
  done.add('2o')
  assert.equal(paused(iPaused).length, 1)
  assert.deepStrictEqual(paused(nIdle), ['- auto-cycle paused: session idle, waiting for you'])
  for (const { n, f } of idleBehind) {
    assert.equal(paused(f).length, 1, n)
    assert.equal(toasts(f).length, 1, n)
    assert.ok(!paused(f).some((l) => l.includes('session idle')), n)
  }
  assert.equal(claimSeen, 0)
  assert.equal(paused(iGate).length, 0)
  assert.equal(paused(iReady).length, 0)
  assert.equal(paused(iBg).length, 0)
})
test("2p: every Stop persists its background tasks and ready line for the next idle_prompt (S4): the first explains the idle, the second does not", () => {
  const s4 = fixture('s4')
  run(s4, { background_tasks: [{ id: 'b' }] })
  let s4a = null
  try { s4a = JSON.parse(fs.readFileSync(stopFactsFile(s4.session), 'utf8')) } catch { /* asserted below */ }
  note(s4, 'idle_prompt')
  run(s4, { last_assistant_message: 'Asked Scott a question.' })
  note(s4, 'idle_prompt')
  assert.equal(s4a?.backgroundEmpty, false)
  assert.equal(s4a?.ready, true)
  assert.deepStrictEqual(paused(s4), ['- auto-cycle paused: session idle, waiting for you'])
})
// RB5-2 end to end: a permission prompt, a second one with no turn end between (refused), a Stop, a third (written); an
// API error, a Stop, a second API error (written); an idle stop after an R7 from an earlier turn is written, after an R3
// it is not; with no turn end known a second R7 is refused.
const R7P = '- auto-cycle paused: waiting for your permission approval', R8R = 'session idle, waiting for you'
const perm = { hook_event_name: 'Notification', notification_type: 'permission_prompt' }, fail = { hook_event_name: 'StopFailure', error: 'overloaded' }
const turn = { last_assistant_message: 'working' }
const IA = {}
test("2c14: a second permission prompt after the session's next Stop is written and toasted, and not before it, and a second API error after a Stop too; an idle stop behind an R7 from an earlier turn is written, behind an R3 not; with no Stop known a second R7 is refused (E8-R29, RB5-2)", () => {
  const rb52 = fixture('rb5-2'), pane = { HERDR_PANE_ID: 'w9:prb52' }
  for (const p of [perm, perm, turn, perm, fail, turn, fail]) run(rb52, p, pane)
  const idleAfter = (name, lines) => { const f = fixture(name, { lines }); run(f, turn, { HERDR_PANE_ID: `w9:p${name}` }); note(f, 'idle_prompt', {}, { HERDR_PANE_ID: `w9:p${name}` }); return f }
  IA.idle7 = idleAfter('idle-after-r7', [R7P]); IA.idle3 = idleAfter('idle-after-r3', R3L)
  IA.noFacts = fixture('no-stop-facts', { lines: [R7P] }); run(IA.noFacts, perm, { HERDR_PANE_ID: 'w9:pnofacts' })
  done.add('2c14')
  assert.deepStrictEqual(paused(rb52), ['- auto-cycle paused: waiting for your permission approval', '- auto-cycle paused: waiting for your permission approval', '- auto-cycle paused: Claude API error: overloaded', '- auto-cycle paused: Claude API error: overloaded'])
  assert.equal(toasts(rb52).length, 4)
  assert.equal(paused(IA.idle7).at(-1), `- auto-cycle paused: ${R8R}`)
  assert.equal(paused(IA.idle7).length, 2)
  assert.ok(!paused(IA.idle3).some((l) => l.includes('session idle')), JSON.stringify(paused(IA.idle3)))
  assert.equal(paused(IA.noFacts).length, 1)
})
// RB6-3: each of E8-D7's live-work conditions, carried from a Stop to the next idle_prompt, writes no R8.
let liveBehind = null
test('2o2: a seat, a gate, a codex job, a background task or a session cron live at the Stop: the next idle_prompt writes no paused line (E8-D7, E8-D18, RB6-3)', () => {
  liveBehind = [['seat', { background_tasks: undefined }, seatUp], ['gate', {}, gateLive], ['codex job', {}, codexLive], ['background task', { background_tasks: [{ id: 'b1' }] }], ['session cron', { session_crons: [{ id: 'c1' }] }]]
    .map(([n, more, pre], i) => {
      const f = fixture(`idle-live-${i}`); pre?.(f); const env = { HERDR_PANE_ID: `w9:plive${i}` }
      run(f, { last_assistant_message: 'working', ...more }, env); note(f, 'idle_prompt', {}, env); return { n, f, more }
    })
  done.add('2o2')
  for (const { n, f } of liveBehind) assert.deepStrictEqual(paused(f), [], n)
})
// E8-R31, DP6-B1: a StopFailure and a submitted prompt end a turn too.
const ups = { hook_event_name: 'UserPromptSubmit', prompt: 'go on' }
const TE = {}
test('2c15: a turn ended by a StopFailure or a submitted prompt: a repeat API error and a repeat permission prompt are written and toasted; with no turn end between, refused; UserPromptSubmit writes and prints nothing, keeps the Stop facts, and stands down when off or for a subagent (E8-R31, DP6-B1)', () => {
  TE.sf = fixture('turn-end-stopfailure'); const sfPane = { HERDR_PANE_ID: 'w9:psf2' }
  run(TE.sf, fail, sfPane); run(TE.sf, fail, sfPane)
  const it = fixture('turn-end-prompt'), itPane = { HERDR_PANE_ID: 'w9:pit' }
  stopFacts(it, { backgroundEmpty: true, cronsEmpty: true, ready: false })
  run(it, perm, itPane); const itUps = run(it, ups, itPane); run(it, perm, itPane)
  TE.itFacts = JSON.parse(fs.readFileSync(stopFactsFile(it.session), 'utf8'))
  const nb = fixture('no-turn-end'), nbPane = { HERDR_PANE_ID: 'w9:pnb' }
  run(nb, perm, nbPane); run(nb, perm, nbPane)
  TE.upsOff = fixture('ups-off', { lines: ['- auto-cycle: off'] }); const upsOffR = run(TE.upsOff, ups)
  const upsSub = fixture('ups-subagent'), upsSubR = run(upsSub, { ...ups, agent_id: 'a1' })
  TE.upsQuiet = fixture('ups-quiet', { lines: ['- auto-cycle paused: resume typed twice, no reply from the new session'] }); const upsQuietR = run(TE.upsQuiet, ups, { HERDR_PANE_ID: 'w9:pupsq' })
  done.add('2c15')
  assert.deepStrictEqual(paused(TE.sf), ['- auto-cycle paused: Claude API error: overloaded', '- auto-cycle paused: Claude API error: overloaded'])
  assert.equal(toasts(TE.sf).length, 2)
  assert.deepStrictEqual(paused(it), [R7P, R7P])
  assert.equal(toasts(it).length, 2)
  assert.equal(itUps.out, '')
  assert.equal(itUps.code, 0)
  assert.equal(TE.itFacts.backgroundEmpty, true)
  assert.equal(TE.itFacts.cronsEmpty, true)
  assert.equal(TE.itFacts.ready, false)
  assert.equal(paused(nb).length, 1)
  assert.equal(toasts(nb).length, 1)
  assert.equal(upsOffR.out, '')
  assert.equal(fs.existsSync(state.turnEndFile(TE.upsOff.session)), false)
  assert.deepStrictEqual(calls(TE.upsOff), [])
  assert.equal(upsSubR.out, '')
  assert.equal(fs.existsSync(state.turnEndFile(upsSub.session)), false)
  assert.deepStrictEqual(calls(upsSub), [])
  assert.equal(upsQuietR.out, '')
  assert.deepStrictEqual(calls(TE.upsQuiet), [])
  assert.equal(fs.existsSync(state.turnEndFile(TE.upsQuiet.session)), true)
})

// Clause 1x (TA2): hook-event sequences, driven through the real hook in-process (runHook in dctr-cycle.mjs, with
// process.exit, stdout and stderr stubbed and herdr a tripwire on PATH: no pane is set, so the hook makes no herdr
// call and its token is read through its one seam, autocycleToken). Every sequence of up to EV_LEN steps over
// EV_STEPS, from a record Open with auto-cycle on and no warned line, the record-side steps a warned line, an alarm, a
// ruling and a prose line quoting a paused line in two code spans (DSP7-B1), which is no pause, walked depth first with
// the state files snapshotted and restored between siblings. An interrupt is a turn that ends with no event, so it is
// the empty step. The oracle reads the record's own lines and keeps its own turn end and Stop facts, per E8-D18 as
// amended by E8-R27 to E8-R31; its judgements never call the code under test, which it uses only to spell the expected
// token (pausedToken) and to read the token's seam (d):
//   a. a permission_prompt or StopFailure writes its line unless one of the same event stands after the latest turn
//      end (Stop, StopFailure, UserPromptSubmit), a StopFailure's own turn end taken before its line;
//   b. an idle_prompt writes R8 only when the last Stop said ready false, no background task and no cron, and no
//      pause stands but an R7, R8 or R9 at or before the latest turn end;
//   c. each line an event writes is shown in that event's pane message and nowhere else, and alerted once;
//   d. the token names the last standing pause while any stands, else reads the cycle count;
//   e. a UserPromptSubmit writes nothing, alerts nothing and prints nothing.
// "Stands" here: a paused line after the latest on or warned line, an alarm pause not answered by a later ruling line.
const EV_LEN = 4
const EV_STEPS = [
  ['S', { last_assistant_message: 'working' }], ['Sb', { last_assistant_message: 'working', background_tasks: [{ id: 'b1' }] }],
  ['Sc', { last_assistant_message: 'working', session_crons: [{ id: 'c1' }] }], ['Sr', { last_assistant_message: 'Handoff written.\nauto-cycle: ready' }],
  ['F', { hook_event_name: 'StopFailure', error: 'overloaded' }], ['U', { hook_event_name: 'UserPromptSubmit', prompt: 'go on' }],
  ['P', { hook_event_name: 'Notification', notification_type: 'permission_prompt' }], ['I', { hook_event_name: 'Notification', notification_type: 'idle_prompt' }],
  ['W', null], ['A', null], ['R', null], ['Q', null],
]
const evQ = '- `auto-cycle paused: R7` means the hook saw a permission prompt; I approved it with `yes`'
const EVX = {}
test(`1x: hook-event sequences of up to ${EV_LEN} steps over Stop (ready or not, with background tasks, with crons), StopFailure, UserPromptSubmit, the two prompts, and warned, alarm, ruling and quoting prose lines, through runHook in process: the oracle's writes, alerts, messages and token hold at every step, and herdr is never called (E8-D18, E8-R27 to E8-R31, TA2)`, () => {
  const ev = EVX.ev = fixture('event-enum', { warned: false, latch: false })
  const evHash = crypto.createHash('sha1').update(path.resolve(ev.record)).digest('hex').slice(0, 16)
  fs.mkdirSync(autoCycleDir(), { recursive: true })
  const evMarkers = () => fs.readdirSync(autoCycleDir()).filter((n) => n.startsWith(`alerted-${evHash}-`) || n.startsWith(`shown-${evHash}-`))
  const evFiles = [stopFactsFile(ev.session), state.turnEndFile(ev.session)]
  const evSnap = () => ({ record: fs.readFileSync(ev.record, 'utf8'), files: evFiles.map((f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null)), markers: new Set(evMarkers()) })
  const evRestore = (s) => {
    fs.writeFileSync(ev.record, s.record)
    evFiles.forEach((f, i) => (s.files[i] === null ? fs.rmSync(f, { force: true }) : fs.writeFileSync(f, s.files[i])))
    for (const n of evMarkers()) if (!s.markers.has(n)) fs.rmSync(path.join(autoCycleDir(), n))
  }
  const EXIT = Symbol('exit')
  const saved = { exit: process.exit, out: process.stdout.write, err: process.stderr.write, env: { ...process.env } }
  const trip = EVX.trip = path.join(tmp, 'ev-bin'); fs.mkdirSync(trip)
  fs.writeFileSync(path.join(trip, 'herdr'), `#!/bin/sh\necho "$@" >> ${path.join(tmp, 'ev-herdr.log')}\nexit 1\n`); fs.chmodSync(path.join(trip, 'herdr'), 0o755)
  done.add('1x-setup')
  const hookEvent = (more) => {
    let out = ''
    process.exit = () => { throw EXIT }
    process.stdout.write = (c) => { out += c; return true }
    process.stderr.write = () => true
    try { runHook(JSON.stringify(payload(ev, more))) } catch (e) { if (e !== EXIT) throw e } finally {
      process.exit = saved.exit; process.stdout.write = saved.out; process.stderr.write = saved.err
    }
    let j = null
    try { j = out ? JSON.parse(out) : null } catch { /* reported below */ }
    return { out, shown: (j?.systemMessage || '').split('\n').filter((l) => l.startsWith('doctrine auto-cycle paused: ')) }
  }
  // The oracle's reading of the record: its own classification, never the code under test's.
  const evCode = (r) => (r === 'waiting for your permission approval' ? 'R7' : r === 'session idle, waiting for you' ? 'R8' : /^Claude API error: /.test(r) ? 'R9' : /alarm fired, ruling needed$/.test(r) ? 'R3' : 'other')
  const evRead = () => {
    const lines = fs.readFileSync(ev.record, 'utf8').replace(/\n$/, '').split('\n')
    const anchor = lines.reduce((a, l, i) => (/^- auto-cycle: (on|warned) /.test(l) ? i + 1 : a), 0)
    const pauses = lines.map((l, i) => ({ l, line: i + 1 })).filter(({ l }) => l.startsWith('- auto-cycle paused: ')).map(({ l, line }) => { const t = / \[session ([^\s\]]+)\]$/.exec(l), reason = l.slice(21, t ? -t[0].length : undefined); return { line, reason, tag: t?.[1] ?? null, code: evCode(reason) } })
    const ruled = (p) => lines.some((l, i) => i + 1 > p.line && l.startsWith('- ruling: '))
    return { count: lines.length, pauses, standing: pauses.filter((p) => p.line > anchor && !(p.code === 'R3' && ruled(p))) }
  }
  const evBad = { a: [], b: [], c: [], d: [], e: [] }
  let evCount = 0
  const evNote = (k, seq, what) => { if (evBad[k].length < 3) evBad[k].push(`[${seq.join(' ')}] ${what}`) }
  const walk = (seq, model) => {
    if (seq.length === EV_LEN) return
    const snap = evSnap()
    for (const [name, more] of EV_STEPS) {
      const s = [...seq, name], before = evRead(), m = { ...model }
      if (more === null) {
        fs.appendFileSync(ev.record, { W: `- auto-cycle: warned ${ev.session} 60%\n`, A: '- alarm: round fired 2026-09-24T01:00:00Z count 4\n', R: '- ruling: R9 2026-09-24T02:00:00Z go on\n', Q: `${evQ}\n` }[name])
      } else {
        const ends = name.startsWith('S') || name === 'F' || name === 'U'
        if (ends) m.turnEnd = before.count
        const markersBefore = new Set(evMarkers())
        const r = hookEvent(more)
        evCount++
        const afterRead = evRead(), wrote = afterRead.pauses.filter((p) => p.line > before.count)
        const standsSince = (code) => before.standing.some((p) => p.code === code && p.line > m.turnEnd)
        for (const p of wrote) if (['R7', 'R8', 'R9'].includes(p.code) !== (p.tag === ev.session)) evNote('a', s, `wrote ${p.reason} tagged ${p.tag}`)
        if (name === 'P' || name === 'F') {
          const code = name === 'P' ? 'R7' : 'R9', want = !standsSince(code)
          if ((wrote.length === 1 && wrote[0].code === code) !== want || wrote.length > 1) evNote('a', s, `wrote ${JSON.stringify(wrote.map((p) => p.reason))}, expected ${want ? code : 'nothing'}`)
        }
        if (name === 'I') {
          const f = m.facts, want = Boolean(f) && f.ready === false && f.bg === false && f.cron === false &&
            !before.standing.some((p) => !(['R7', 'R8', 'R9'].includes(p.code) && p.line <= m.turnEnd))
          if ((wrote.length === 1 && wrote[0].code === 'R8') !== want || wrote.length > 1) evNote('b', s, `wrote ${JSON.stringify(wrote.map((p) => p.reason))}, expected ${want ? 'R8' : 'nothing'}`)
        }
        if (name === 'U' && (wrote.length || r.out !== '' || evMarkers().length !== markersBefore.size)) evNote('e', s, `wrote ${wrote.length}, printed ${JSON.stringify(r.out)}`)
        if (name !== 'U') {
          const shownReasons = r.shown.map((l) => l.slice('doctrine auto-cycle paused: '.length))
          if (wrote.length > 1 || shownReasons.length !== wrote.length || !wrote.every((p) => shownReasons.some((x) => x.startsWith(`${p.reason}. `))))
            evNote('c', s, `wrote ${JSON.stringify(wrote.map((p) => p.reason))} shown ${JSON.stringify(shownReasons)}`)
          for (const p of wrote) if (!fs.existsSync(path.join(autoCycleDir(), `alerted-${evHash}-${p.line}`)) || !fs.existsSync(path.join(autoCycleDir(), `shown-${evHash}-${p.line}`))) evNote('c', s, `line ${p.line} not marked alerted and shown`)
        }
        if (name.startsWith('S')) m.facts = { ready: name === 'Sr', bg: name === 'Sb', cron: name === 'Sc' }
      }
      const now = evRead(), token = autocycleToken(parseRecord(fs.readFileSync(ev.record, 'utf8')).entries, 0)
      if (now.standing.length ? token !== pausedToken(now.standing.at(-1).reason) : !token.startsWith('auto-cycle on·')) evNote('d', s, `token ${token} with ${JSON.stringify(now.standing.map((p) => p.reason))}`)
      walk(s, m)
      evRestore(snap)
    }
  }
  for (const k of ['HERDR_PANE_ID', 'HERDR_ENV', 'HERDR_WORKSPACE_ID', 'DCTR_VIEW_REQUEST_DIR', 'CLAUDE_PROJECT_DIR']) delete process.env[k]
  process.env.PATH = `${trip}:${process.env.PATH}`
  try { walk([], { turnEnd: 0, facts: null }) } finally { process.env = saved.env }
  done.add('1x')
  assert.ok(evCount > 0)
  assert.deepStrictEqual({ ...evBad, herdr: fs.existsSync(path.join(tmp, 'ev-herdr.log')) }, { a: [], b: [], c: [], d: [], e: [], herdr: false })
})
// RB7-3: a StopFailure's own R9 holds the idle rule until a turn ends after it.
test('2c16: a StopFailure then an idle_prompt in the same turn: the R9 is written and the idle stop writes no R8 behind it (E8-R28, E8-R31, RB7-3)', () => {
  const f = fixture('stopfailure-then-idle'), pane = { HERDR_PANE_ID: 'w9:psfi' }
  run(f, { last_assistant_message: 'working' }, pane); run(f, fail, pane); note(f, 'idle_prompt', {}, pane)
  assert.deepStrictEqual(paused(f), ['- auto-cycle paused: Claude API error: overloaded'])
})
// ORC7-1: the hook runs when its tree is reached through a symlink (a symlinked config or plugin dir).
let linkHooks = null
test('2s (ORC7-1): run through a symlinked hooks directory, the hook still runs: a bogus event exits 0 and prints its stand-down line', () => {
  linkHooks = path.join(tmp, 'linked-hooks'); fs.symlinkSync(import.meta.dirname, linkHooks)
  const r = checked(spawnSync(process.execPath, [path.join(linkHooks, 'dctr-cycle.mjs')], { input: JSON.stringify({ hook_event_name: 'Bogus', session_id: 's-link' }), env: baseEnv, encoding: 'utf8', ...LIMIT }), 'the hook')
  done.add('2s-link')
  assert.equal(r.status, 0)
  assert.ok(r.stderr.includes('auto-cycle skipped — not a Stop, Notification, StopFailure or UserPromptSubmit event (Bogus)'), r.stderr)
})
// RB8-2: stdin that cannot be read (a directory) stands the hook down with exit 0, as every other failure does.
test('2t: stdin that cannot be read stands the hook down with exit 0 and a reason, never a stack (RB8-2)', () => {
  const dirFd = fs.openSync(tmp, 'r')
  let r
  try { r = checked(spawnSync(process.execPath, [hook], { stdio: [dirFd, 'pipe', 'pipe'], env: baseEnv, encoding: 'utf8', ...LIMIT }), 'the hook') } finally { fs.closeSync(dirFd) }
  assert.equal(r.status, 0)
  assert.ok(r.stderr.includes('auto-cycle skipped — hook payload was not readable'), r.stderr)
  assert.ok(!r.stderr.includes('    at '), r.stderr)
})
// E8-R33 end to end: a Stop whose background tasks all ended launches, and its facts let the next idle stop pause.
test('2c17: background tasks that all completed, failed or were killed: the Stop launches and the next idle stop may pause; running, unknown status, a mixed list or a non-object entry waits (E8-R33, K2-BG)', () => {
  const DONE = [{ id: 'a', type: 'subagent', status: 'completed', description: 'x' }, { id: 'b', status: 'failed' }, { id: 'c', status: 'killed' }]
  const bgDone = fixture('bg-done'), bgDoneR = run(bgDone, { background_tasks: DONE })
  const bgIdle = fixture('bg-done-idle'); run(bgIdle, { background_tasks: DONE, last_assistant_message: 'working' }, { HERDR_PANE_ID: 'w9:pbgi' }); note(bgIdle, 'idle_prompt', {}, { HERDR_PANE_ID: 'w9:pbgi' })
  const bgWait = [[{ id: 'a', status: 'running' }], [{ id: 'a' }], [...DONE, { id: 'd', status: 'running' }], ['x']].map((tasks, i) => { const f = fixture(`bg-live-${i}`); return { f, r: run(f, { background_tasks: tasks }) } })
  assert.ok(launched(bgDoneR), show(bgDone, bgDoneR))
  assert.equal(paused(bgIdle).at(-1), '- auto-cycle paused: session idle, waiting for you')
  for (const { f, r } of bgWait) {
    assert.ok(!launched(r), show(f, r))
    assert.equal(paused(f).length, 0, show(f, r))
  }
})
// The typer stub is spawned detached, so wait for the launching fixtures' records, however loaded the host is.
test("2q: the typer is spawned only for the launching fixtures, with the pane, session, transcript length, the Stop's start time, record, tree hash and cycle number", async () => {
  need('2a', '2c', '2c2', '2c4', '2l', '2l2')
  const stubbed = (f) => (fs.existsSync(f.stubLog) ? fs.readFileSync(f.stubLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [])
  const launchers = [G.good, G.goodT, G.goodS, PR.pgF, pb, bkWork.f, ...resolved.map((x) => x.f)]
  for (const deadline = Date.now() + 30000; Date.now() < deadline && !launchers.every((f) => stubbed(f).length); ) await new Promise((r) => setTimeout(r, 50))
  const { good } = G
  const ga = stubbed(good)[0]
  assert.equal(stubbed(good).length, 1)
  assert.equal(ga.pane, 'w9:p1')
  assert.equal(ga.session, good.session)
  assert.equal(ga.length, fs.statSync(good.transcript).size)
  assert.equal(ga.record, good.record)
  assert.match(ga.hash, /^[0-9a-f]{40}$/)
  assert.equal(ga.n, 1)
  assert.equal(ga.project, good.proj)
  assert.equal(ga.phase, 'e8-fixture')
  assert.ok(ga.stopAt >= G.goodBefore && ga.stopAt <= G.goodAfter, JSON.stringify(ga))
  for (const { name, f } of negs) assert.equal(stubbed(f).length, 0, name)
  assert.equal(stubbed(PR.capF).length, 0)
  assert.equal(stubbed(PR.npF).length, 0)
  assert.equal(stubbed(PR.pgF).length, 1)
  assert.equal(stubbed(G.goodS).length, 1)
})

// R-A2: a marker kept for its pane, or never removed, holds the cycle only while its work still runs.
const RA2_ID = 'ag-ra2'
const ra2Seat = (role) => (f) => write(path.join(seatsDir(f.session), 'dctr-ra2-1.json'), JSON.stringify({ agent: 'dctr-ra2-1', agent_id: RA2_ID, paneId: 'w9:p7', ...(role ? { role } : {}) }))
const ra2Cc = (f) => path.join(f.dir, 'cc')
const ra2JobFile = (f) => path.join(ra2Cc(f), 'plugins/data/codex-openai-codex/state', `${path.basename(f.proj)}-ra2/jobs/task-ra2.json`)
const ra2Job = (status) => (f) => {
  ra2Seat(CODEX_ROLE)(f)
  if (status) write(ra2JobFile(f), JSON.stringify({ id: 'task-ra2', workspaceRoot: f.proj, createdAt: new Date().toISOString(), status }))
}
const ra2JobRaw = (text) => (f) => { ra2Seat(CODEX_ROLE)(f); write(ra2JobFile(f), text) }
const ra2Link = (job) => (f) => {
  const file = path.join(f.dir, 'linked-job.json')
  if (job !== undefined) write(file, job)
  write(path.join(seatsDir(f.session), 'dctr-ra2-1.json'), JSON.stringify({ agent: 'dctr-ra2-1', agent_id: RA2_ID, paneId: 'w9:p7', role: CODEX_ROLE, codexJob: file }))
}
const ra2Dangling = (f) => { fs.mkdirSync(seatsDir(f.session), { recursive: true }); fs.symlinkSync(path.join(f.dir, 'gone.json'), path.join(seatsDir(f.session), 'dctr-ra2-1.json')) }
let RA2 = null, ra2Idle = null
const ra2 = (n) => RA2.find((x) => x.name === n)
test('2s (R-A2): a seat marker the Stop does not list holds no cycle, a listed seat and a running codex job do, a missing job file is finished, an unparseable one holds, and a marker gone mid-read is gone; each exits 0', () => {
  RA2 = [
    ['stale seat, not listed', ra2Seat(), {}, true],
    ['seat listed as background work', ra2Seat(), { background_tasks: [{ id: RA2_ID, type: 'subagent', status: 'running' }] }, false],
    ['seat listed with an ended status', ra2Seat(), { background_tasks: [{ id: RA2_ID, type: 'subagent', status: 'completed' }] }, false],
    ['codex seat, no link, its job running', ra2Job('running'), {}, false],
    ['codex seat, no link, its job completed', ra2Job('completed'), {}, true],
    ['codex seat, no link, no job', ra2Job(null), {}, true],
    ['codex seat, no link, an unreadable job record', ra2JobRaw('{'), {}, false],
    ['codex seat, its job file missing', ra2Link(undefined), {}, true],
    ['codex seat, its job file unparseable', ra2Link('{'), {}, false],
    ['a marker gone between listing and read', ra2Dangling, {}, true],
  ].map(([name, pre, more, want]) => {
    const f = fixture(`ra2-${name.replace(/[^a-z0-9]+/gi, '-')}`); pre(f)
    return { name, f, more, want, r: run(f, more, { CLAUDE_CONFIG_DIR: ra2Cc(f) }) }
  })
  done.add('2s-ra2')
  for (const { name, f, r, want } of RA2) {
    assert.equal(launched(r), want, `${name}: ${show(f, r)}`)
    assert.equal(r.code, 0, name)
  }
})
test('2s2: R-A2: the idle_prompt judges the markers against the list its Stop saw: a stale seat no longer hides an idle session (R8 written), a listed one still does', () => {
  ra2Idle = [['stale', {}, true], ['listed', { background_tasks: [{ id: RA2_ID, type: 'subagent', status: 'completed' }] }, false]].map(([n, more, r8], i) => {
    const f = fixture(`ra2-idle-${n}`); ra2Seat()(f); const env = { HERDR_PANE_ID: `w9:pra2i${i}` }
    run(f, { last_assistant_message: 'working', ...more }, env); note(f, 'idle_prompt', {}, env); return { n, f, r8, more }
  })
  done.add('2s2')
  for (const { n, f, r8 } of ra2Idle) assert.equal(paused(f).some((l) => l.includes('session idle')), r8, `${n}: ${JSON.stringify(paused(f))}`)
})

// ---------------------------------------------------------------- clause 3: the fixtures carry it

const gitQuiet = (repoDir, ...a) => { try { return git(repoDir, ...a) } catch (e) { if (typeof e.status === 'number' && e.signal == null) return null; throw e } }
const ra2Marker = (n) => { try { return JSON.parse(fs.readFileSync(path.join(seatsDir(ra2(n).f.session), 'dctr-ra2-1.json'), 'utf8')) } catch { return null } }
const ra2JobAt = (n) => { try { return JSON.parse(fs.readFileSync(ra2JobFile(ra2(n).f), 'utf8')) } catch { return null } }
const notJson = (file) => { try { JSON.parse(fs.readFileSync(file, 'utf8')); return false } catch (e) { return e instanceof SyntaxError } }
test('3r: without the hook: each R-A2 fixture still holds the marker it was built with (no codexJob where none was linked, the role and agent id as written), the listed ones are the only payloads naming that id, the looked-up jobs carry their statuses in this workspace, the linked files are missing or unparseable, and the dangling marker is a link to nothing', () => {
  need('2s-ra2')
  for (const n of ['stale seat, not listed', 'seat listed as background work']) {
    assert.equal(ra2Marker(n)?.agent_id, RA2_ID, n)
    assert.ok(!ra2Marker(n).codexJob, n)
    assert.ok(!ra2Marker(n).role, n)
  }
  assert.equal(RA2.filter((x) => JSON.stringify(x.more).includes(RA2_ID)).map((x) => x.name).join(), 'seat listed as background work,seat listed with an ended status')
  assert.equal(backgroundLive(ra2('seat listed with an ended status').more.background_tasks), false)
  assert.equal(ra2JobAt('codex seat, no link, its job running')?.status, 'running')
  assert.equal(ra2JobAt('codex seat, no link, its job completed')?.status, 'completed')
  assert.equal(ra2JobAt('codex seat, no link, its job running')?.workspaceRoot, ra2('codex seat, no link, its job running').f.proj)
  assert.equal(ra2JobAt('codex seat, no link, no job'), null)
  for (const n of ['codex seat, no link, its job running', 'codex seat, no link, no job']) {
    assert.equal(ra2Marker(n)?.role, CODEX_ROLE, n)
    assert.ok(!ra2Marker(n).codexJob, n)
  }
  assert.equal(fs.existsSync(ra2Marker('codex seat, its job file missing')?.codexJob || '/'), false)
  assert.equal(notJson(ra2Marker('codex seat, its job file unparseable').codexJob), true)
  const m = path.join(seatsDir(ra2('a marker gone between listing and read').f.session), 'dctr-ra2-1.json')
  assert.equal(fs.lstatSync(m).isSymbolicLink(), true)
  assert.equal(fs.existsSync(m), false)
})
test("3r2: without the hook: the listed idle fixture lists its seat with an ended status, so backgroundLive alone cannot hold it while inFlightIds names it, and the unreadable-record fixture's job file does not parse", () => {
  need('2s-ra2', '2s2')
  const t = ra2Idle.find((x) => x.n === 'listed').more.background_tasks
  assert.equal(backgroundLive(t), false)
  assert.equal(inFlightIds(t).has(RA2_ID), true)
  assert.equal(notJson(ra2JobFile(ra2('codex seat, no link, an unreadable job record').f)), true)
})
test("3a0: without the hook: the no-git project has no .git above it, the boundary project's git shim prints the boundary stop real git prints at /dev unless GIT_DISCOVERY_ACROSS_FILESYSTEM is set and git's answer when it is, the linked-docs lane has no .git above it as written while its handoff, in the repository the link reaches, is uncommitted with no commit, the linked-file lane's handoff is a link with no .git above it as written while the file it reaches is uncommitted with no commit, the outside-link project's handoff a link committed after the warning to a file with no .git above it while its memory file is modified, the chain project and its last repository clean with every file tracked while the middle repository alone calls its link modified, and the HEAD fixture's .git is a directory without HEAD that git rejects", () => {
  need('2b2', '2b3', '2b4', '2b5', '2b6', '2b7', '2c')
  const sp = (cmd, args, env) => checked(spawnSync(cmd, args, { encoding: 'utf8', env, ...LIMIT }), cmd)
  const above = (h) => { for (let d = path.dirname(h); ; d = path.dirname(d)) { try { fs.lstatSync(path.join(d, '.git')); return false } catch {} if (path.dirname(d) === d) return true } }
  assert.equal(above(path.join(B.noGit.proj, 'docs/handoffs/h.md')), true, 'no-git')
  const shimRev = (env) => sp(path.join(B.boundaryBin, 'git'), ['-C', B.crossT.proj, 'rev-parse', '--is-inside-work-tree'], { ...genv, GIT_DISCOVERY_ACROSS_FILESYSTEM: '', ...env })
  const b = shimRev({}), across = shimRev({ GIT_DISCOVERY_ACROSS_FILESYSTEM: '1' })
  const linkedSt = sp('git', ['-C', B.linkedDocs.proj, 'status', '--porcelain', '--', 'docs/handoffs/h.md'], genv)
  assert.equal(above(path.join(B.linkedLane, 'docs/handoffs/h.md')), true, 'linked-docs')
  assert.equal(fs.lstatSync(path.join(B.linkedLane, 'docs')).isSymbolicLink(), true)
  assert.equal(linkedSt.status, 0)
  assert.notEqual(linkedSt.stdout.trim(), '')
  assert.equal(gitQuiet(B.linkedDocs.proj, 'log', '--format=%H', '--', 'docs/handoffs/h.md'), '')
  const fileSt = sp('git', ['-C', B.linkedFile.proj, 'status', '--porcelain', '--', 'docs/handoffs/h.md'], genv), fileLink = path.join(B.linkedFileLane, 'docs/handoffs/h.md')
  assert.equal(above(fileLink), true, 'linked-file')
  assert.equal(fs.lstatSync(fileLink).isSymbolicLink(), true)
  assert.equal(fs.realpathSync(fileLink), fs.realpathSync(path.join(B.linkedFile.proj, 'docs/handoffs/h.md')))
  assert.equal(fileSt.status, 0)
  assert.notEqual(fileSt.stdout.trim(), '')
  assert.equal(gitQuiet(B.linkedFile.proj, 'log', '--format=%H', '--', 'docs/handoffs/h.md'), '')
  const outSt = (p) => sp('git', ['-C', B.outLinkC.proj, 'status', '--porcelain', '--', p], genv).stdout
  assert.equal(fs.lstatSync(B.outLinkH).isSymbolicLink(), true)
  assert.equal(above(B.outLinkTarget), true, 'out-link target')
  assert.equal(outSt('docs/handoffs/h.md'), '')
  assert.match(outSt('SESSION_MEMORY.md'), / M SESSION_MEMORY\.md/)
  assert.ok(Number(gitQuiet(B.outLinkC.proj, 'log', '-1', '--format=%ct', '--', 'docs/handoffs/h.md')) * 1000 >= T0)
  // The chain project's handoff link and repoC clean with every file tracked (the hook's paused line is the project's
  // only other change), and repoB alone calling its link, still a link, modified.
  const stAll = (d, ...p) => gitQuiet(d, 'status', '--porcelain', '--untracked-files=all', '--', ...p), lsOk = (d, p) => gitQuiet(d, 'ls-files', '--error-unmatch', p) !== null
  assert.equal(fs.lstatSync(B.chainH).isSymbolicLink(), true)
  assert.equal(fs.lstatSync(path.join(B.chainB, 'h.md')).isSymbolicLink(), true)
  assert.equal(fs.realpathSync(B.chainH), fs.realpathSync(path.join(B.chainCC, 'h2.md')))
  assert.equal(stAll(B.chainC.proj, 'docs/handoffs/h.md', 'SESSION_MEMORY.md'), '')
  assert.equal(stAll(B.chainB), 'M h.md')
  assert.equal(stAll(B.chainCC), '')
  for (const [d, p] of [[B.chainC.proj, 'docs/handoffs/h.md'], [B.chainB, 'h.md'], [B.chainCC, 'h1.md'], [B.chainCC, 'h2.md']]) assert.ok(lsOk(d, p), `${d} ${p}`)
  const real = sp('git', ['-C', '/dev', 'rev-parse', '--is-inside-work-tree'], { ...genv, LC_ALL: 'C' })
  const head = neg('a .git directory missing HEAD').f.proj
  const hr = sp('git', ['-C', head, 'rev-parse', '--is-inside-work-tree'], { ...genv, LC_ALL: 'C' })
  const form = 'fatal: not a git repository (or any parent up to mount point '
  assert.equal(across.status, 0)
  assert.equal(across.stdout.trim(), 'true')
  assert.equal(b.status, 128)
  assert.equal(real.status, 128)
  assert.ok(b.stderr.startsWith(form), b.stderr)
  assert.ok(real.stderr.startsWith(form), real.stderr)
  assert.match(b.stderr, /Stopping at filesystem boundary/)
  assert.equal(hr.status, 128)
  assert.equal(fs.statSync(path.join(head, '.git')).isDirectory(), true)
  assert.equal(fs.existsSync(path.join(head, '.git', 'HEAD')), false)
})
test("3a: without the hook: the tracked fixture's handoff is not ignored and has no commit, the tracked good one has one, the ignored one is ignored", () => {
  need('2a', '2c')
  const tracked = neg('tracked handoff with no backup commit').f
  assert.equal(gitQuiet(tracked.proj, 'check-ignore', 'docs/handoffs/h.md'), null)
  assert.equal(gitQuiet(tracked.proj, 'log', '--format=%H', '--', 'docs/handoffs/h.md'), '')
  assert.match(gitQuiet(G.goodT.proj, 'log', '-1', '--format=%H', '--', 'docs/handoffs/h.md'), /^[0-9a-f]{40}$/)
  assert.equal(gitQuiet(G.good.proj, 'check-ignore', 'docs/handoffs/h.md'), 'docs/handoffs/h.md')
})
test("3a2: without the hook: the early-commit fixture's handoff is committed, clean, written after the warning and committed before it", () => {
  const beforeC = neg('tracked handoff committed only before the warning').f
  assert.ok(Number(git(beforeC.proj, 'log', '-1', '--format=%ct', '--', 'docs/handoffs/h.md')) * 1000 < T0)
  assert.equal(git(beforeC.proj, 'status', '--porcelain', '--', 'docs/handoffs/h.md'), '')
  assert.ok(fs.statSync(path.join(beforeC.proj, 'docs/handoffs/h.md')).mtimeMs > T0)
})
test("3a5: without the hook: the claim fixture's first claim existed with a dead pid, and after the append its latest auto-cycle line is the R4 paused line, with no ready line after it", () => {
  need('2c9')
  assert.equal(fs.existsSync(claimFile(CL.cl.session, CL.firstKey)), true)
  assert.equal(claimHeld(claimFile(CL.cl.session, CL.firstKey)), false)
  assert.equal(parseRecord(fs.readFileSync(CL.cl.record, 'utf8')).entries.filter((e) => e.kind === 'auto-cycle').at(-1).line, CL.pausedLine)
})
test("3a6: without the hook: each ready-after fixture's record holds its paused line after this session's warned line and the ready line as its last auto-cycle line", () => {
  need('2c8')
  for (const { n, f, line } of hidden) {
    const es = parseRecord(fs.readFileSync(f.record, 'utf8')).entries.filter((e) => e.kind === 'auto-cycle')
    const p = es.findIndex((e) => e.sub === 'paused'), w = es.findIndex((e) => e.sub === 'warned')
    assert.ok(w >= 0 && p > w, n)
    assert.equal(es.at(-1).sub, 'ready', n)
    assert.equal(`- auto-cycle paused: ${es[p].reason}`, line, n)
  }
})
test("3a7: without the hook: the manual-clear record's R10 sits before the recorded session start, and the start file names the line count at the /clear", () => {
  need('2c10')
  const start = JSON.parse(fs.readFileSync(state.sessionStartFile(mc.record), 'utf8')), ps = parseRecord(fs.readFileSync(mc.record, 'utf8')).entries.filter((e) => e.sub === 'paused')
  assert.ok(start >= ps[0].line, `start ${start}`)
  assert.ok(start < ps.at(-1).line, `start ${start}`)
})
test("3a8: without the hook: the RB4-2 record's R15 line comes after its cycle line and after the recorded session start, with no auto-cycle line between it and the new session's pauses", () => {
  need('2c12')
  const es = parseRecord(fs.readFileSync(rb2.record, 'utf8')).entries
  const start = JSON.parse(fs.readFileSync(state.sessionStartFile(rb2.record), 'utf8'))
  const r15 = es.find((e) => e.reason === 'resume typed twice, no reply from the new session')
  assert.ok(r15)
  assert.ok(r15.line > start)
  assert.ok(r15.line > es.find((e) => e.sub === 'cycle').line)
  assert.ok(!es.some((e) => e.kind === 'auto-cycle' && e.line > r15.line && e.sub !== 'paused'))
})
test('3a11: without the hook: each idle-behind fixture holds its own paused line, after the warned line, and a Stop facts file saying no background task and no ready line', () => {
  need('2o')
  for (const { n, f } of idleBehind) {
    const es = parseRecord(fs.readFileSync(f.record, 'utf8')).entries, p = es.filter((e) => e.sub === 'paused')
    const facts = JSON.parse(fs.readFileSync(stopFactsFile(f.session), 'utf8'))
    assert.ok(p.length >= 1, n)
    assert.ok(p[0].line > es.find((e) => e.sub === 'warned').line, n)
    assert.equal(facts.backgroundEmpty, true, n)
    assert.equal(facts.ready, false, n)
    assert.match(p[0].reason, ({ R7: /^waiting for your/, R2: /^phase Blocked/, R3: /^time alarm/, R4: /^open question Q5/, question: /^question: / })[n])
  }
})
test('3a12: without the hook: the pre-warning question sits after the cycle line and after the recorded session start, with no warned line after it', () => {
  need('2c13')
  const es = parseRecord(fs.readFileSync(qpre.record, 'utf8')).entries, qp = es.find((e) => /^question: /.test(e.reason || ''))
  assert.ok(qp.line > JSON.parse(fs.readFileSync(state.sessionStartFile(qpre.record), 'utf8')))
  assert.ok(qp.line > es.find((e) => e.sub === 'cycle').line)
  assert.ok(!es.some((e) => e.sub === 'warned' && e.line > qp.line))
})
test("3a13: the idle-after fixtures' turn end carries a record line at or after their earlier pause and their Stop facts no background task and no ready line, and the no-facts fixture has neither file", () => {
  need('2c14')
  for (const f of [IA.idle7, IA.idle3]) {
    const facts = JSON.parse(fs.readFileSync(stopFactsFile(f.session), 'utf8')), end = JSON.parse(fs.readFileSync(state.turnEndFile(f.session), 'utf8'))
    const p = parseRecord(fs.readFileSync(f.record, 'utf8')).entries.find((e) => e.sub === 'paused')
    assert.ok(Number.isInteger(end.line), f.name)
    assert.ok(end.line >= p.line, f.name)
    assert.equal(end.record, path.resolve(f.record))
    assert.equal(facts.backgroundEmpty, true)
    assert.equal(facts.ready, false)
  }
  assert.equal(fs.existsSync(stopFactsFile(IA.noFacts.session)), false)
  assert.equal(fs.existsSync(state.turnEndFile(IA.noFacts.session)), false)
})
test('3a14: without the hook: the live-work fixtures carry their condition (a seat, gate or codex marker, or a Stop with a background task or a cron), and each Stop said its message was not ready', () => {
  need('2o2')
  for (const { n, f, more } of liveBehind) {
    const facts = JSON.parse(fs.readFileSync(stopFactsFile(f.session), 'utf8'))
    assert.equal(facts.ready, false, n)
    if (n === 'background task') { assert.equal(more.background_tasks?.length, 1); assert.equal(facts.backgroundEmpty, false) }
    else if (n === 'session cron') { assert.equal(more.session_crons?.length, 1); assert.equal(facts.cronsEmpty, false); assert.equal(facts.backgroundEmpty, true) }
    else assert.equal(fs.readdirSync(seatsDir(f.session)).length, 1, n)
  }
})
test("3a15: without the hook: the StopFailure fixture had no Stop (no Stop facts), the prompt fixture's Stop facts were written by this suite before any event, the off fixture ends switched off, and the quiet fixture's typer pause stands after its warned line", () => {
  need('2c15')
  assert.equal(fs.existsSync(stopFactsFile(TE.sf.session)), false)
  assert.deepStrictEqual(Object.keys(TE.itFacts), ['backgroundEmpty', 'cronsEmpty', 'ready'])
  assert.equal(parseRecord(fs.readFileSync(TE.upsOff.record, 'utf8')).entries.filter((e) => e.sub === 'on' || e.sub === 'off').at(-1).sub, 'off')
  const es = parseRecord(fs.readFileSync(TE.upsQuiet.record, 'utf8')).entries
  assert.ok(es.find((e) => e.sub === 'paused').line > es.find((e) => e.sub === 'warned').line)
})
test('3a16: without the hook: the event-enumeration record, as restored, holds State Open and an on line and no warned or paused line, its session has no gauge latch (so a ready Stop never launches), its quoting line is not a paused line by its own text and holds two code spans, and the herdr tripwire is executable', () => {
  need('1x-setup')
  const evHead = fs.readFileSync(EVX.ev.record, 'utf8').split('\n')
  assert.ok(evHead.includes('- State: Open'))
  assert.ok(evHead.some((l) => /^- auto-cycle: on /.test(l)))
  assert.ok(!evHead.some((l) => /^- auto-cycle: warned|^- auto-cycle paused: /.test(l)))
  assert.equal(fs.existsSync(path.join(stateDir(EVX.ev.session), 'gauge.json')), false)
  assert.equal(evQ.startsWith('- auto-cycle paused: '), false)
  assert.equal(evQ.split('`').length - 1, 4)
  assert.notEqual(fs.statSync(path.join(EVX.trip, 'herdr')).mode & 0o111, 0)
})
test("3a18: the control: the same template written as `State: Paused` is read by none of 2g2's readers as that pause, and status no longer lists either phase as it did (E8-D16)", () => {
  assert.ok(TEMPLATE, 'no template in the resume skill')
  const control = firstActionPause(TEMPLATE.replace('auto-cycle paused:', 'State: Paused.'), 'control')
  const fapOk = (rs) => rs.every((x) => x.paused && x.standing && x.action && x.before && x.after === x.before)
  assert.equal(fapOk(control), false)
  for (const x of control) {
    assert.equal(x.paused, false, JSON.stringify(x))
    assert.match(x.before, /^  e8 phase: - State: (Open|Blocked)/)
    assert.equal(x.after, '  none found in the searched paths')
  }
})
test("3a19: without the hook: the shim, given an empty session, answers a pane whose agent_session.value is the empty string", () => {
  const reply = JSON.parse(execFileSync(path.join(bin, 'herdr'), ['pane', 'get', 'w9:p1'], { env: { ...baseEnv, SHIM_LOG: path.join(tmp, 'empty-probe.log'), SHIM_SESSION: '' }, encoding: 'utf8', ...LIMIT }))
  assert.equal(reply.result.pane.agent_session?.value, '')
})
test("3a17: without the hook: the linked hooks directory is a symlink whose real path is this suite's own", () => {
  need('2s-link')
  assert.equal(fs.lstatSync(linkHooks).isSymbolicLink(), true)
  assert.equal(fs.realpathSync(linkHooks), fs.realpathSync(import.meta.dirname))
  assert.notEqual(linkHooks, import.meta.dirname)
})
test('3a3: without the hook: the bookkeeping fixture committed a change to every excluded path, and the other a real run-state file too', () => {
  need('2l2')
  for (const p of ['SESSION_MEMORY.md', 'docs/handoffs/h0.md', '.doctrine/auto-cycle.note', '.doctrine/records/r.md', '.doctrine/records/r-run-state.md']) assert.equal(git(bk.f.proj, 'log', '-1', '--format=%s', '--', p), 'docs(session): backup', p)
  assert.equal(git(bkWork.f.proj, 'log', '-1', '--format=%s', '--', 'notes/run-state.md'), 'docs(session): backup')
})
test("3b: without the hook: the early handoff's mtime is before the latch's warning time, and the good one's after", () => {
  need('2a')
  assert.ok(fs.statSync(path.join(neg('handoff before the warning').f.proj, 'docs/handoffs/h.md')).mtimeMs < T0)
  assert.ok(fs.statSync(path.join(G.good.proj, 'docs/handoffs/h.md')).mtimeMs > T0)
})
test("3c: without the hook: the Q1 stop file sits only in the record's repo, a separate git repo", () => {
  need('2c')
  const q1 = negs.find((n) => n.name.startsWith('stop file in the record')).f
  assert.equal(fs.existsSync(path.join(q1.proj, '.doctrine/auto-cycle.stop')), false)
  assert.equal(fs.existsSync(path.join(q1.recRoot, '.doctrine/auto-cycle.stop')), true)
  assert.equal(fs.existsSync(path.join(q1.recRoot, '.git')), true)
  assert.notEqual(q1.recRoot, q1.proj)
})
test("3d: without the hook: the no-progress record carries two cycle lines with the tree's own hash and only backup waves after them, and the progress fixture a changed file", () => {
  need('2l')
  assert.equal(fs.readFileSync(PR.npF.record, 'utf8').split('\n').filter((l) => l === cyc(2, PR.hNow) || l === cyc(1, PR.hNow)).length, 2)
  assert.equal(git(PR.pgF.proj, 'diff', '--name-only'), 'src.txt')
})
// The limit fixtures, read without the hook: each text carries its kind's phrase by this suite's own pattern, the
// server_error text neither, the no-run hook call's environment holds no DCTR_ROLE or DCTR_RUN, and its record is
// active, so the R9 it must still write is reachable.
test("3y: without the hook: the five limit texts read account, account, account, model, other by this suite's own patterns; the no-run environment carries no DCTR_ROLE or DCTR_RUN; its record is Open with auto-cycle on; the reset fixtures' clocks fall where each case says", () => {
  need('2y6')
  const own = { account: /^You've hit your [^·]+ limit · resets /, model: /^You've reached your \w+ limit/ }
  const kindOf = (t) => (own.account.test(t) ? 'account' : own.model.test(t) ? 'model' : 'other')
  assert.deepStrictEqual(['session', 'fiveHour', 'weekly', 'fable', 'server'].map((k) => kindOf(LIMIT_TEXTS[k])), ['account', 'account', 'account', 'model', 'other'])
  assert.ok(!('DCTR_ROLE' in baseEnv))
  assert.ok(!('DCTR_RUN' in baseEnv))
  assert.match(fs.readFileSync(LM.noRunFx.record, 'utf8'), /- State: Open\n- auto-cycle: on cap 10/)
  assert.equal(new Date(Date.parse('2026-11-09T13:00:00Z') + 9 * 3600000).getUTCHours(), 22)
  assert.equal(new Date(NOW + 9 * 3600000).getUTCHours(), 13)
})
