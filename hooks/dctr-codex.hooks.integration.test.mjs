// node:test port of the clauses of the deleted hooks/dctr-codex.hooks.selftest.mjs that no landed test carries whole:
// restore on a SessionStart clear and on the sources it must ignore (its clauses 1a and 1a2), the auto-cycle hook on
// Codex events (1c to 1c10, 2a), 1f whole (its PermissionRequest and Stop driving the auto-cycle hook, its PostToolUse
// driving the gauge, dctr-gauge.mjs, and its SessionStart clear driving the restore hook, dctr-restore.mjs, the four in
// the old order in one project), the watcher end to end (1d to 1d20, 3d20), the typer on Codex (1e to 1e21), the
// process listing (1g or 1g-ps, 1g2, 1g3), and the fixture proofs that rest on them (3a, 3b, 3c's typer half, 3e, 3f,
// 3g or 3g-ps, 3g2, 3g3, 3h, 3i, 3j, and 3k, which the old file did not have). Its clauses 1b to 1b10, 2b, 3c's gauge
// half and 3d are carried by hooks/dctr-gauge.integration.test.mjs, whose own codex 1f runs 1f's PostToolUse alone. The hook payloads, the captured rollout lines and the
// pane texts come from dctr-codex.fixtures.mjs (Codex 0.156.1, or 0.160.0 where the constant says so) with their
// session id, transcript_path and cwd pointed at a fixture tree (the typer cases' prompt gate payload included), the
// red-team marker's file pointed there too, and beyond those only the fields a case passes in its own call set over the
// capture (a Stop's last_assistant_message, turn_id or stop_hook_active, 1c3's StopFailure fields, 1a2's agent_id and
// agent_type) or a line its comment names as derived; beside them the herdr shim writes synthetic user, skill and
// assistant lines into the typer's new rollout, and 1g2's ps listings are written by hand in the captured shape. Each
// hook runs as a `node` process with its payload on stdin, and the typer and the watcher with their arguments as JSON
// in argv, under a `herdr` PATH shim that logs every call and plays one pane, in a herdr TUI pane wX:p1 with
// CLAUDE_PROJECT_DIR naming an empty decoy. The suite's own re-run under argv0 `codex` (below) gets the caller's
// environment with HC_TERMINAL_ID deleted and every other variable, DCTR_* among them, kept. Of the caller's environment
// every other child this file spawns gets only PATH, HOME, USER, LOGNAME, SHELL, LANG, LC_* and TZ, with TMPDIR set to
// the temp tree; to those the hook, typer, watcher and work processes add HERDR_ENV, TERM_PROGRAM and HERDR_PANE_ID for
// pane wX:p1, CLAUDE_CONFIG_DIR and CLAUDE_PROJECT_DIR under the tree, the shim's PATH entry, GIT_CONFIG_GLOBAL=/dev/null,
// GIT_CONFIG_NOSYSTEM=1 and a git author and committer, and what each test sets, the ps read of the suite's start time
// adds LC_ALL=C, and 1g3's listing child replaces PATH. No other DCTR_*, HERDR_*, CLAUDE_*, CODEX_* or GIT_* variable of
// the caller reaches any of those children. This file's own git() runs with those two GIT_CONFIG variables and the git
// author and committer, and adds -c core.hooksPath=/dev/null and -c commit.gpgsign=false, so no config, hook or signing
// setting of the caller's runs when it builds the fixture repos; a git a hook starts gets the two GIT_CONFIG variables
// and the author and committer, and no -c setting from this file. processListing(), which 1g and 1g-ps call in this
// process, reads /proc where there is one (1g); on macOS (1g-ps) it starts its own ps children with this process's
// environment (LC_ALL=C added) and under no time bound this file sets. The hooks read the session's
// background work under the nearest ancestor whose argv0 is `codex`, so this file runs itself again under argv0 `codex`
// before any test, and the hooks and the typer it runs itself, and the work processes it starts, sit under it, as they
// sit under Codex; a watcher is started in the background by an sh spawned detached, so it runs in that shell's new
// session and process group, not the suite's, and is reparented when the shell exits, which it does at once. Once its
// shell has exited it runs outside the suite's codex ancestry, as the watcher the UserPromptSubmit hook spawns detached
// runs (that one leads a session of its own); until then its parent chain is watcher, sh, the suite, so a watcher
// reading its ancestry before its shell has exited can reach the suite. The typer a hook launches detached (1e17's)
// leaves the suite's ancestry the same way, once the hook that launched it has exited. What a watcher starts (the real
// cycle hook, where no stub stands in for it, 1d17's among them) runs under the watcher, and so outside the suite's
// codex ancestry once the watcher's shell has exited; before then its chain is that child, the watcher, sh, the suite.
// A temp directory whose path or real path holds a ':' or a newline is refused before anything is made, since the
// shim's PATH entry would split on the one and the lines this file reads on the other. Tests run in file order over one
// temp tree this file makes, sets as TMPDIR and removes; a test that reads what an earlier test made throws a plain Error
// when that setup did not complete, and 1a2 does the same when 1a's restore file does not name r-new.
// Each old clause's conjuncts are asserted one by one after the same runs. Every child this file waits on runs under a
// timeout with SIGKILL, and one that times out, dies on a signal or fails to spawn throws (the prompt gate's inside the
// herdr shim, which then exits non-zero), except these: the ps reads that find 1g's zombie and 3f's read of a work
// process's environment take any failure as an empty reading, as the old file did; the idle and work processes and 1g's
// zombie parent are started under a timeout and never waited on unless a test ends them; and a watcher's exit is seen
// only as its pid gone, in a ps read that returns within 90 s of the watcher's pid being read, or the test throws, its exit status never read; on any failure of that wait, its
// launch included, the watcher's pid, once read, is killed with SIGKILL and dropped, so teardown never signals it. Titles name the cases each test
// runs and the outcome it asserts.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import * as F from './dctr-codex.fixtures.mjs'
import { CODEX_RESUME_LINE, codexBackground } from './dctr-codexhost.mjs'
import { LAUNCH_MESSAGE } from './dctr-pauses.mjs'
import { stateDir, seatsDir, restoreFile, stopFactsFile, stopHeldFile, processListing, psProcs } from './dctr-state.mjs'

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID

// The suite as the session's Codex process (probe P-PROC): run again under argv0 `codex`, its exit this run's exit.
if (path.basename(process.argv0) !== 'codex') {
  const r = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { argv0: 'codex', stdio: 'inherit', timeout: 900000, killSignal: 'SIGKILL' })
  if (r.error) throw r.error
  if (r.signal) throw new Error(`the suite under argv0 codex was killed by ${r.signal}`)
  process.exit(r.status)
}

// The shim's bin goes first on PATH, which a ':' would split, and the record, the logs and ps output are read line by
// line, which a newline in a path would split; both checked, on the temp directory and its real path, before anything is made.
for (const t of [os.tmpdir(), fs.realpathSync(os.tmpdir())]) {
  if (t.includes(':')) throw new Error(`the temp directory ${JSON.stringify(t)} holds a ':', which would split the shim's PATH entry`)
  if (t.includes('\n')) throw new Error(`the temp directory ${JSON.stringify(t)} holds a newline, which would split the lines this file reads`)
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-codex-hooks-'))
// Teardown signals the pids still listed (the watchers this file started, 1g's zombie parent, 1d13's helper and the
// idle root) before removing the tree, so none writes into it while it goes. A pid leaves the list once its process is seen gone.
const orphans = []
const drop = (pid) => { const i = orphans.indexOf(pid); if (i >= 0) orphans.splice(i, 1) }
// A child of this process: listed until its exit is seen.
const track = (c) => { orphans.push(c.pid); c.on('exit', () => drop(c.pid)); return c }
after(() => {
  for (const pid of orphans) { try { process.kill(pid) } catch { /* already gone */ } }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
})
process.env.TMPDIR = tmp
// A Claude Code payload in a pane writes the pane's mode file under the config dir, which must never be the real one here.
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'config')

const here = import.meta.dirname
const LIMIT = { timeout: 30000, killSignal: 'SIGKILL' }
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const jl = (...ls) => ls.flat(Infinity).join('\n') + '\n'
// Of the caller's environment a child gets only these variables, so a DCTR_*, HERDR_*, CLAUDE_*, CODEX_* or GIT_*
// variable of a live session or run (DCTR_RUN would send 1c3's StopFailure to that run's limits.log) never reaches it.
// TZ is kept because a ps child prints local time, which 1g-ps parses in this process and compares with what
// processListing(), run here under this process's TZ, read: a child without it would print another zone's time.
const callerEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TZ)$/.test(k))), TMPDIR: tmp }
// The fixture repos' git reads no global or system config, so no caller's hooksPath, hook or signing setting runs.
const genv = { ...callerEnv, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
const git = (repo, ...args) => execFileSync('git', ['-C', repo, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { encoding: 'utf8', env: genv, stdio: ['ignore', 'pipe', 'pipe'], ...LIMIT }).trim()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const done = new Set()
const need = (...steps) => { for (const s of steps) if (!done.has(s)) throw new Error(`prerequisite setup ${s} did not complete`) }

// ---------------------------------------------------------------- the herdr shim: logs every call, plays one pane

const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
fs.writeFileSync(path.join(bin, 'herdr'), `#!/usr/bin/env node
const fs = require('fs')
const args = process.argv.slice(2)
let st = {}; try { st = JSON.parse(fs.readFileSync(process.env.SHIM_STATE, 'utf8')) } catch {}
const save = () => fs.writeFileSync(process.env.SHIM_STATE, JSON.stringify(st))
fs.appendFileSync(process.env.SHIM_LOG, JSON.stringify(args) + '\\n')
if (args[0] === 'pane' && args[1] === 'get') {
  if (st.gone) { process.stderr.write('{"error":{"code":"pane_not_found","message":"no such pane"}}\\n'); process.exit(1) }
  st.gets = (st.gets || 0) + 1; save()
  const session = st.resumed ? st.newSession : st.session
  console.log(JSON.stringify({ result: { pane: { pane_id: args[2], agent_status: st.status || 'done', focused: st.gets <= (st.focusedGets || 0), ...(session ? { agent_session: { value: session } } : {}) } } }))
} else if (args[0] === 'pane' && args[1] === 'read') {
  if (st.readFails) { process.stderr.write('{"error":{"code":"server_error"}}\\n'); process.exit(1) }
  // readSeq: what the first reads return, one each, whatever the stage; blankReads: what the first reads after a /clear
  // that took return, one each, before the new chat's composer is drawn; blankStays: what every read after it returns
  // until the resume line.
  if (st.readSeq?.length) { const t = st.readSeq.shift(); save(); process.stdout.write(t) }
  else if (st.cleared && !st.resumed && (st.blankStays !== undefined || st.blankReads?.length)) {
    const t = st.blankReads?.length ? st.blankReads.shift() : st.blankStays
    save(); process.stdout.write(t)
  } else process.stdout.write(st.resumed && st.afterResume ? st.afterResume : st.clearedAt && st.cleared ? (st.after ?? st.before) : st.before)
} else if (args[0] === 'pane' && args[1] === 'run') {
  const restore = () => fs.writeFileSync(st.restoreFile, JSON.stringify({ session_id: st.newSession, transcript_path: st.newTranscript }))
  const at = new Date().toISOString(), msg = (role, text) => JSON.stringify({ timestamp: at, type: 'response_item', payload: { type: 'message', role, content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }] } })
  if (args[3] === '/clear') {
    st.clearedAt = Date.now()
    // clearTakes false: the /clear never reached Codex (it merged into a draft), so the old session runs on.
    st.cleared = st.clearTakes !== false
    // A host that fires SessionStart at /clear, as Claude Code does: the restore file and herdr name the new chat now.
    if (st.cleared && st.startAtClear) { st.resumed = true; restore() }
    // The user submits a prompt in the new chat before the typer's resume line: Codex fires SessionStart, so the
    // restore file and herdr's session name the new chat, and the prompt is the chat's first user message.
    if (st.cleared && st.userStarts) { st.resumed = true; restore(); fs.appendFileSync(st.newTranscript, msg('user', 'hello there') + '\\n') }
    save()
  }
  else if (st.onResume === 'write' || st.onResume === 'abort' || st.onResume === 'silent' || st.onResume === 'none') {
    // Codex 0.160.0: a cleared pane's first prompt starts the new chat, SessionStart (the restore file, unless the
    // restore hook stood down: onResume none; herdr's own hook names the session) running to its end before
    // UserPromptSubmit. A /clear that did not take leaves the prompt in the old session. Then the real prompt gate
    // judges the payload, and a blocked prompt runs no turn and writes no prompt (probe-ups U1, U2).
    if (st.cleared && !st.resumed) { st.resumed = true; if (st.onResume !== 'none') restore() }
    // The payload names the session the prompt runs in and that session's transcript.
    const session = st.cleared ? st.newSession : st.session
    const g = require('child_process').spawnSync(process.execPath, [st.gateScript], { input: JSON.stringify({ ...st.ups, session_id: session, transcript_path: st.cleared ? st.newTranscript : st.oldTranscript, prompt: args[3] }), env: { ...process.env, HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HC_TERMINAL_ID: '', HERDR_PANE_ID: args[2] }, encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL' })
    if (g.error) throw g.error
    if (g.signal) throw new Error('the prompt gate was killed by ' + g.signal)
    let verdict = 'pass'
    try { if (g.stdout) verdict = JSON.parse(g.stdout).decision } catch { verdict = 'unparsed' }
    st.gate = [...(st.gate || []), { session, verdict, code: g.status }]
    save()
    if (verdict === 'pass' && g.status === 0) {
      // abort: the resume turn interrupted before any answer (st.abortLines, RESUME_ABORTED); silent: no answer yet.
      const lines = st.onResume === 'abort' ? st.abortLines : st.onResume === 'silent' || st.onResume === 'none' ? [msg('user', args[3])]
        : [...(st.firstLines || []), msg('user', args[3]), msg('user', '<skill>\\n<name>doctrine:doctrine-resume</name>'), msg('assistant', 'Resuming.')]
      fs.appendFileSync(st.newTranscript, lines.join('\\n') + '\\n')
    }
  }
}
process.exit(0)
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
const baseEnv = { ...genv, PATH: `${bin}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR, HERDR_PANE_ID: 'wX:p1' }
// A herdr TUI pane, so the hooks read HERDR_PANE_ID as their pane (herdrPane), whatever terminal runs the suite.
Object.assign(baseEnv, { HERDR_ENV: '1', TERM_PROGRAM: 'herdr' })
// A CLAUDE_PROJECT_DIR naming another directory: a Codex session inherits whatever launched it, and must read its own cwd.
const decoy = path.join(tmp, 'decoy'); fs.mkdirSync(decoy)
baseEnv.CLAUDE_PROJECT_DIR = decoy

// ---------------------------------------------------------------- the fixture tree

function repo(dir) {
  fs.mkdirSync(dir, { recursive: true })
  git(dir, 'init', '-q'); write(path.join(dir, 'src.txt'), 'one\n'); write(path.join(dir, '.gitignore'), 'SESSION_MEMORY.md\ndocs/handoffs/\n')
  git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'init')
  return dir
}
/** A project whose memory file names a handoff naming the record; `lines` follow the on line. */
function project(name, { on = '- auto-cycle: on cap 10 tier 10000', lines = [], state = 'Open' } = {}) {
  const dir = path.join(tmp, 'fx', name), proj = repo(path.join(dir, 'proj'))
  const record = path.join(proj, '.doctrine/records/r.md')
  write(record, ['# e10-fixture record', 'Wrapper: doctrine-code', '', `- State: ${state}`, ...(on ? [on] : []), ...lines, ''].join('\n'))
  write(path.join(proj, 'SESSION_MEMORY.md'), '# Session memory\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md | state: open\n')
  write(path.join(proj, 'docs/handoffs/h.md'), 'supersedes: none\nphase: `e10-fixture`, state: Open\nrecord: `.doctrine/records/r.md`\nwrapper: doctrine-code\n\n# Handoff\n')
  return { name, dir, proj, record, shimLog: path.join(dir, 'shim.log'), shimState: path.join(dir, 'shim.json') }
}
const rollout = (f, id, lines) => { const p = path.join(f.dir, 'sessions', `rollout-2026-09-28T18-52-46-${id}.jsonl`); write(p, lines.length ? jl(lines) : ''); return p }
const as = (base, f, id, transcript, more = {}) => ({ ...base, session_id: id, transcript_path: transcript, cwd: f.proj, ...more })
/** One hook run: its payload on stdin, its stdout parsed where it is not empty (stdout that is not JSON throws). */
function hook(name, f, payload, env = {}) {
  const r = spawnSync('node', [path.join(here, name)], { input: JSON.stringify(payload), env: { ...baseEnv, SHIM_LOG: f.shimLog, SHIM_STATE: f.shimState, ...env }, encoding: 'utf8', ...LIMIT })
  if (r.error) throw r.error
  if (r.signal) throw new Error(`${name} was killed by ${r.signal}`)
  return { code: r.status, out: r.stdout, err: r.stderr, j: r.stdout ? JSON.parse(r.stdout) : null }
}
/** A process that idles two minutes. node, not sleep: macOS's ps shows no environment for a platform binary such as
 *  /bin/sleep, so the listing would read its CODEX_SESSION_ID as unknown there rather than as what it carries. */
const idle = (env) => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { env, stdio: 'ignore', timeout: 130000, killSignal: 'SIGKILL' })
/** Background work of the session: a command as Codex runs one, CODEX_SESSION_ID in its environment, under this
 *  process (the suite's Codex). `end` kills it and resolves once it is reaped, so no listing reads it after. */
const work = () => {
  const c = idle({ ...baseEnv, CODEX_SESSION_ID: 'work' })
  return { pid: c.pid, end: () => new Promise((r) => { if (c.exitCode !== null || c.signalCode !== null) r(); else { c.on('exit', r); c.kill() } }) }
}
const recLines = (f, re) => fs.readFileSync(f.record, 'utf8').split('\n').filter((l) => re.test(l))
// A hook's R7, R8 and R9 lines end with their writer's ` [session <id>]`; most tests compare them without it.
const untag = (ls) => ls.map((l) => l.replace(/ \[session [^\s\]]+\]$/, ''))
const calls = (f) => (fs.existsSync(f.shimLog) ? fs.readFileSync(f.shimLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
const shim = (f, st) => write(f.shimState, JSON.stringify(st))
/** A CONDITION, not a duration: until `pred` holds, at most 30 s, so a loaded host only slows the test. */
const until = async (pred) => { for (const end = Date.now() + 30000; !pred() && Date.now() < end;) await sleep(20); return pred() }
const gets = (f) => calls(f).filter((c) => c[0] === 'pane' && c[1] === 'get').length
/** Each watcher poll asks herdr for its pane before it decides, so a second pane read since `from` means its first
 *  poll has decided and fired whatever it fires. */
const polled = (f, from) => until(() => gets(f) >= from + 2)
const hasLine = (file) => { try { return fs.readFileSync(file, 'utf8').trim() !== '' } catch { return false } }
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }
const events = (file) => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) } catch { return [] } }
const hookLog = (id) => { try { return fs.readFileSync(path.join(stateDir(id), 'hook.log'), 'utf8') } catch { return '' } }
const body = (c) => String(c[c.indexOf('--body') + 1])
const notes = (f) => calls(f).filter((c) => c[0] === 'notification')
const sysMsg = (r) => r.j?.systemMessage || ''
// The stub stands in for the typer, the watcher or the cycle hook: it appends what it is handed to STUB_LOG.
const stub = path.join(tmp, 'stub.mjs')
fs.writeFileSync(stub, `import fs from 'node:fs'\nfs.appendFileSync(process.env.STUB_LOG, (process.argv[2] ?? fs.readFileSync(0, 'utf8')) + '\\n')\n`)
const warnedLatch = (id) => write(path.join(stateDir(id), 'gauge.json'), JSON.stringify({ session_id: id, warned: true, warnedAt: Date.now() - 60000 }))
const READY = 'Handoff written.\nauto-cycle: ready'

// ---------------------------------------------------------------- clauses 1a and 1a2: restore on Codex SessionStart sources

let rs, rsT
test('1a: restore, a SessionStart clear for r-new in pane wX:p1 with CLAUDE_PROJECT_DIR naming the decoy: exit 0, SessionStart additionalContext under 2,000 characters naming the record, e10-fixture and doctrine:doctrine-code, the restore file naming r-new and its rollout, herdr called zero times', () => {
  rs = project('restore')
  rsT = rollout(rs, 'r-new', [])
  const rs1 = hook('dctr-restore.mjs', rs, as(F.SS_CLEAR, rs, 'r-new', rsT))
  const rsFile = readJson(restoreFile('wX:p1'))
  done.add('1a')
  const ctx = rs1.j?.hookSpecificOutput?.additionalContext
  assert.equal(typeof ctx, 'string', rs1.out)
  assert.equal(rs1.code, 0, `${rs1.out} ${rs1.err}`)
  assert.equal(rs1.j?.hookSpecificOutput?.hookEventName, 'SessionStart', rs1.out)
  assert.ok(ctx.includes(rs.record), ctx)
  assert.ok(ctx.includes('e10-fixture'), ctx)
  assert.ok(ctx.includes('doctrine:doctrine-code'), ctx)
  assert.ok(ctx.length < 2000, String(ctx.length))
  assert.equal(rsFile?.session_id, 'r-new', JSON.stringify(rsFile))
  assert.equal(rsFile?.transcript_path, rsT)
  assert.equal(calls(rs).length, 0, JSON.stringify(calls(rs)))
})

// The old clause ran after 1a, in 1a's project, pane and rollout, with 1a's restore file standing; 1a's run is its setup.
test('1a2: restore, after 1a\'s SessionStart clear for r-new wrote the restore file in pane wX:p1, SessionStart compact (r-c), startup (r-s) and a clear carrying agent_id a1 (r-a), with the same rollout: each exits 0 printing nothing on stdout, and herdr is called zero times', () => {
  need('1a')
  if (readJson(restoreFile('wX:p1'))?.session_id !== 'r-new') throw new Error('setup: 1a\'s clear for r-new left no restore file naming it')
  const quiet = [as(F.SS_COMPACT, rs, 'r-c', rsT), as(F.SS_STARTUP, rs, 'r-s', rsT), as(F.SS_CLEAR, rs, 'r-a', rsT, { agent_id: 'a1', agent_type: 'worker' })].map((p) => hook('dctr-restore.mjs', rs, p))
  for (const [i, r] of quiet.entries()) {
    assert.equal(r.code, 0, `${i} ${r.err}`)
    assert.equal(r.out, '', String(i))
  }
  assert.equal(calls(rs).length, 0, JSON.stringify(calls(rs)))
})

// ---------------------------------------------------------------- clause 1c: the auto-cycle hook on Codex events

let pr, prT
test('1c: perm, a PermissionRequest for k1: exit 0, the paused line waiting for your permission approval tagged [session k1], a notification whose body starts with it, the autocycle report-metadata token, no decision printed', () => {
  pr = project('perm')
  prT = rollout(pr, 'k1', F.TUI_TURN)
  const r = hook('dctr-cycle.mjs', pr, as(F.PERMISSION, pr, 'k1', prT))
  assert.equal(r.code, 0, r.err)
  assert.ok(recLines(pr, /^- auto-cycle paused: /)[0]?.endsWith(' [session k1]'), JSON.stringify(recLines(pr, /paused/)))
  assert.equal(JSON.stringify(untag(recLines(pr, /^- auto-cycle paused: /))), JSON.stringify(['- auto-cycle paused: waiting for your permission approval']))
  // 1c1 reads this paused line, so the setup counts as done only once it is asserted.
  done.add('1c')
  assert.ok(calls(pr).some((c) => c[0] === 'notification' && c.includes('--body') && body(c).startsWith('waiting for your permission approval')), JSON.stringify(calls(pr)))
  assert.ok(calls(pr).some((c) => c[1] === 'report-metadata' && c.includes('autocycle=auto-cycle paused·waiting for your permission approval')), JSON.stringify(calls(pr)))
  assert.ok(!/"decision"|permissionDecision/.test(r.out), r.out)
})

test('1c1: perm, a second PermissionRequest for k1 while the first paused line stands: exit 0, still one paused line', () => {
  need('1c')
  const r = hook('dctr-cycle.mjs', pr, as(F.PERMISSION, pr, 'k1', prT))
  assert.equal(r.code, 0, r.err)
  assert.equal(recLines(pr, /^- auto-cycle paused: /).length, 1)
})

test('1c2: perm-off, auto-cycle off, a PermissionRequest for k2: nothing on stdout, no paused line, no herdr call', () => {
  const f = project('perm-off', { on: '- auto-cycle: off' })
  const r = hook('dctr-cycle.mjs', f, as(F.PERMISSION, f, 'k2', rollout(f, 'k2', F.TUI_TURN)))
  assert.equal(r.out, '')
  assert.equal(recLines(f, /paused/).length, 0)
  assert.equal(calls(f).length, 0)
})

test('1c3: stopfail, the StopFailure internal_server_error the watcher hands on for e1: the one paused line Codex API error: internal_server_error', () => {
  const f = project('stopfail')
  const r = hook('dctr-cycle.mjs', f, as(F.STOP_MAIN, f, 'e1', rollout(f, 'e1', F.API_ERROR), { hook_event_name: 'StopFailure', error: 'internal_server_error', dctr_watch: true }))
  assert.equal(JSON.stringify(untag(recLines(f, /^- auto-cycle paused: /))), JSON.stringify(['- auto-cycle paused: Codex API error: internal_server_error']), `${r.out} ${r.err}`)
})

// The Stop's background half (E8-D7 through the table): every other precondition true, a background terminal running.
let held1, held2
test('1c4: bg, a Stop for b1 on the ready line with work under the suite\'s Codex: no typer, background not empty, no launch message; after the work exits the same Stop launches the typer told host codex and session b1; no paused line, no decision', async () => {
  const bg = project('bg', { lines: ['- auto-cycle: warned b1 10000'] })
  warnedLatch('b1')
  const bgT = rollout(bg, 'b1', F.BG_RUNNING)
  const bgLog = path.join(bg.dir, 'typer.log')
  const stopBg = () => hook('dctr-cycle.mjs', bg, as(F.STOP_BG, bg, 'b1', bgT, { last_assistant_message: READY }), { DCTR_TYPER_SCRIPT: stub, STUB_LOG: bgLog })
  shim(bg, { session: 'b1' })
  const bgWork = work()
  const b1 = stopBg()
  const facts1 = readJson(stopFactsFile('b1')); held1 = readJson(stopHeldFile('b1'))
  const launches1 = fs.existsSync(bgLog) ? fs.readFileSync(bgLog, 'utf8').trim().split('\n').length : 0
  fs.appendFileSync(bgT, jl(F.BG_DONE))
  await bgWork.end()
  const b2 = stopBg()
  held2 = readJson(stopHeldFile('b1'))
  done.add('1c4')
  await until(() => hasLine(bgLog))
  const launch = (() => { try { return JSON.parse(fs.readFileSync(bgLog, 'utf8').trim().split('\n').at(-1)) } catch { return null } })()
  assert.equal(b1.code, 0, b1.err)
  assert.equal(launches1, 0)
  assert.ok(!sysMsg(b1).includes(LAUNCH_MESSAGE), b1.out)
  assert.equal(facts1?.backgroundEmpty, false, JSON.stringify(facts1))
  assert.ok(sysMsg(b2).includes(LAUNCH_MESSAGE), `${b2.out} ${b2.err}`)
  assert.equal(launch?.host, 'codex', JSON.stringify(launch))
  assert.equal(launch?.session, 'b1')
  assert.equal(recLines(bg, /paused/).length, 0)
  assert.ok(!/"decision"/.test(b1.out + b2.out))
})

// Standards R4-N2: a Codex started with CODEX_SESSION_ID already set hands that value to its hooks unchanged; with no
// work running, the Stop hook carrying the inherited id must not count as work.
test('1c9: inherited, a Stop for i1 whose hook inherited CODEX_SESSION_ID 01a0eb00-...aa, no work running: exit 0, the launch message, held false', () => {
  const f = project('inherited', { lines: ['- auto-cycle: warned i1 10000'] })
  warnedLatch('i1')
  shim(f, { session: 'i1' })
  const r = hook('dctr-cycle.mjs', f, as(F.STOP_BG, f, 'i1', rollout(f, 'i1', [F.BG_RUNNING, F.BG_DONE]), { last_assistant_message: READY }),
    { DCTR_TYPER_SCRIPT: stub, STUB_LOG: path.join(f.dir, 'typer.log'), CODEX_SESSION_ID: '01a0eb00-0000-7000-8000-0000000000aa' })
  assert.equal(r.code, 0, r.err)
  assert.ok(sysMsg(r).includes(LAUNCH_MESSAGE), `${r.out} ${r.err}`)
  assert.equal(readJson(stopHeldFile('i1'))?.held, false)
})

// R-A2: a Codex Stop's background_tasks names no seat, so a seat marker on Codex keeps the old rule and holds the Stop.
test('1c10: seat-kept, a Stop for k9 with a seat marker and no work running: exit 0, no launch message, no typer log, held true, the stop facts\' inFlight null', () => {
  const f = project('seat-kept', { lines: ['- auto-cycle: warned k9 10000'] })
  warnedLatch('k9')
  write(path.join(seatsDir('k9'), 'dctr-explore-1.json'), JSON.stringify({ agent: 'dctr-explore-1', agent_id: 'ag-k9', paneId: 'w9:pk9' }))
  shim(f, { session: 'k9' })
  const skLog = path.join(f.dir, 'typer.log')
  const r = hook('dctr-cycle.mjs', f, as(F.STOP_BG, f, 'k9', rollout(f, 'k9', [F.BG_RUNNING, F.BG_DONE]), { last_assistant_message: READY }), { DCTR_TYPER_SCRIPT: stub, STUB_LOG: skLog })
  assert.equal(r.code, 0, r.err)
  assert.ok(!sysMsg(r).includes(LAUNCH_MESSAGE), r.out)
  assert.ok(!fs.existsSync(skLog))
  assert.equal(readJson(stopHeldFile('k9'))?.held, true)
  assert.equal(readJson(stopFactsFile('k9'))?.inFlight, null)
})

test('1c8: bg, 1c4\'s two Stops: the first persisted held true for STOP_BG\'s turn at a finite time, the second held false for that turn', () => {
  need('1c4')
  assert.equal(held1?.turn, F.STOP_BG.turn_id, JSON.stringify(held1))
  assert.equal(held1.held, true)
  assert.ok(Number.isFinite(held1.at))
  assert.equal(held2?.turn, F.STOP_BG.turn_id, JSON.stringify(held2))
  assert.equal(held2.held, false)
})

// E10H-B4: the claude -p red team's marker, captured from a real dispatch, with its result file not yet written.
test('1c7: redteam, a Stop for t1 on the ready line with the red-team gate marker and no result file: exit 0, logs wait on gate dctr-gate-1, no launch; once the result file exists the same Stop launches the typer; no paused line', async () => {
  const rt = project('redteam', { lines: ['- auto-cycle: warned t1 10000'] })
  warnedLatch('t1')
  const rtOut = path.join(rt.dir, 'red-team.out')
  write(path.join(stateDir('t1'), 'seats', 'dctr-gate-1.json'), JSON.stringify({ ...F.REDTEAM_MARKER, file: rtOut }))
  shim(rt, { session: 't1' })
  const rtLog = path.join(rt.dir, 'typer.log')
  const rtT = rollout(rt, 't1', F.TUI_TURN)
  const stopRt = () => hook('dctr-cycle.mjs', rt, as(F.STOP_MAIN, rt, 't1', rtT, { last_assistant_message: READY }), { DCTR_TYPER_SCRIPT: stub, STUB_LOG: rtLog })
  const rt1 = stopRt()
  const rtHook1 = hookLog('t1')
  write(`${rtOut}.result`, 'exit=0\n')
  const rt2 = stopRt()
  await until(() => fs.existsSync(rtLog))
  assert.equal(rt1.code, 0, rt1.err)
  assert.match(rtHook1, /Stop decided wait: gate dctr-gate-1 is live/)
  assert.ok(!sysMsg(rt1).includes(LAUNCH_MESSAGE), rt1.out)
  assert.ok(sysMsg(rt2).includes(LAUNCH_MESSAGE), `${rt2.out} ${rt2.err}`)
  assert.ok(fs.existsSync(rtLog))
  assert.equal(recLines(rt, /paused/).length, 0)
})

test('1c5: r12, a Stop for z1 whose pane herdr says runs someone-else: the one paused line could not cycle: this pane now runs a different Codex session', () => {
  const f = project('r12', { lines: ['- auto-cycle: warned z1 10000'] })
  warnedLatch('z1')
  shim(f, { session: 'someone-else' })
  hook('dctr-cycle.mjs', f, as(F.STOP_BG, f, 'z1', rollout(f, 'z1', [F.BG_RUNNING, F.BG_DONE]), { last_assistant_message: 'auto-cycle: ready' }), { DCTR_TYPER_SCRIPT: stub, STUB_LOG: path.join(f.dir, 't.log') })
  assert.equal(JSON.stringify(recLines(f, /paused/)), JSON.stringify(['- auto-cycle paused: could not cycle: this pane now runs a different Codex session']))
})

test('1c6: ups, a UserPromptSubmit for w1 while auto-cycle is on starts the watcher with session w1, its rollout, from its length, pane wX:p1, UPS_MAIN\'s turn and this process as Codex; a Claude Code transcript (w2) and an off record (w3) start none', async () => {
  const up = project('ups')
  const upLog = path.join(up.dir, 'watch.log')
  const upT = rollout(up, 'w1', F.TUI_TURN.slice(0, 3))
  hook('dctr-cycle.mjs', up, as(F.UPS_MAIN, up, 'w1', upT), { DCTR_WATCH_SCRIPT: stub, STUB_LOG: upLog })
  const upOffLog = path.join(up.dir, 'watch-claude.log')
  hook('dctr-cycle.mjs', up, { ...as(F.UPS_MAIN, up, 'w2', path.join(up.dir, 'claude.jsonl')) }, { DCTR_WATCH_SCRIPT: stub, STUB_LOG: upOffLog })
  const upOff = project('ups-off', { on: '- auto-cycle: off' })
  hook('dctr-cycle.mjs', upOff, as(F.UPS_MAIN, upOff, 'w3', rollout(upOff, 'w3', [])), { DCTR_WATCH_SCRIPT: stub, STUB_LOG: path.join(upOff.dir, 'w.log') })
  await until(() => hasLine(upLog))
  const watchArgs = (() => { try { return JSON.parse(fs.readFileSync(upLog, 'utf8').trim()) } catch { return null } })()
  assert.equal(watchArgs?.session, 'w1', JSON.stringify(watchArgs))
  assert.equal(watchArgs.transcript, upT)
  assert.equal(watchArgs.from, fs.statSync(upT).size)
  assert.equal(watchArgs.pane, 'wX:p1')
  assert.equal(watchArgs.turn, F.UPS_MAIN.turn_id)
  assert.equal(watchArgs.codex?.pid, process.pid)
  assert.ok(!fs.existsSync(upOffLog))
  assert.ok(!fs.existsSync(path.join(upOff.dir, 'w.log')))
})

// ---------------------------------------------------------------- clause 1d: the watcher end to end

const WT = JSON.stringify({ poll: 20, idle: 150, max: 5000 })
// Backgrounded by an sh spawned detached, which exits at once, so the watcher runs in that shell's new session and,
// once the shell has exited, orphaned outside the suite's Codex (probe P-PROC), as the UserPromptSubmit hook's
// detached spawn leaves it; before then its parent chain is watcher, sh, the suite.
// Resolves once a ps read that returns within 90 s of the pid being read sees the watcher gone; throws when no pid is
// read, or when no such read does.
function watcher(f, id, transcript, from, env = {}, turn = null, codex = { pid: process.pid, start: null }, pane = 'wX:p1') {
  return new Promise((resolve, reject) => {
    const args = JSON.stringify({ session: id, transcript, cwd: f.proj, project: f.proj, pane, from, turn, codex })
    const sh = spawn('sh', ['-c', 'node "$0" "$1" </dev/null >/dev/null 2>&1 & echo $!', path.join(here, 'dctr-watch.mjs'), args],
      { env: { ...baseEnv, SHIM_LOG: f.shimLog, SHIM_STATE: f.shimState, DCTR_WATCH_TIMES: WT, ...env }, stdio: ['ignore', 'pipe', 'ignore'], detached: true, ...LIMIT })
    let out = '', pid = 0
    // Every reject goes through here: the watcher's pid, once read, is killed once with SIGKILL (ESRCH ignored) and
    // dropped from the list before the promise rejects, so teardown never signals a pid this call rejected on, which
    // may have been reused by then.
    const fail = (e) => {
      if (pid) {
        drop(pid)
        try { process.kill(pid, 'SIGKILL') } catch (k) { if (k.code !== 'ESRCH') { reject(new AggregateError([e, k], `${e.message}; killing the watcher for ${id} (pid ${pid}) then failed: ${k.message}`)); return } }
      }
      reject(e)
    }
    sh.stdout.on('data', (d) => { out += d })
    sh.on('error', fail)
    // 'close', not 'exit': only once stdout has closed has the pid been read.
    sh.on('close', (code, signal) => {
      pid = Number(out.trim()) || 0
      if (pid) orphans.push(pid)
      if (signal || code !== 0) { fail(new Error(`the shell starting a watcher for ${id} ${signal ? `was killed by ${signal}` : `exited ${code}`}`)); return }
      if (!pid) { fail(new Error(`a watcher for ${id} gave no pid`)); return }
      // A zombie is gone, and ps exits 1 with no output on either stream once the pid is reaped; any other ps outcome throws.
      const gone = () => {
        const p = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: callerEnv, ...LIMIT })
        if (p.error) throw p.error
        if (p.signal) throw new Error(`ps reading the watcher for ${id} (pid ${pid}) was killed by ${p.signal}`)
        if (p.status === 0) return p.stdout.trim()[0] === 'Z'
        if (p.status === 1 && p.stdout === '' && p.stderr === '') return true
        throw new Error(`ps reading the watcher for ${id} (pid ${pid}) exited ${p.status} with stderr ${JSON.stringify(p.stderr.trim())} and stdout ${JSON.stringify(p.stdout.trim())}`)
      }
      const end = Date.now() + 90000
      const t = setInterval(() => {
        try {
          // The clock is read after ps returns, so a read that ends past the deadline fails whatever it said.
          const g = gone()
          if (Date.now() > end) { clearInterval(t); fail(new Error(`the watcher for ${id} (pid ${pid}) was not seen gone within 90 s of its pid being read`)) }
          else if (g) { clearInterval(t); drop(pid); resolve() }
        } catch (e) { clearInterval(t); fail(e) }
      }, 20)
    })
  })
}

test('1d: watch-err, a turn a provider 500 ended with no Stop: the one paused line Codex API error: internal_server_error and a notification whose body starts with it', async () => {
  const f = project('watch-err')
  const t = rollout(f, 'x1', [F.TUI_TURN, F.API_ERROR])
  await watcher(f, 'x1', t, Buffer.byteLength(jl(F.TUI_TURN)))
  assert.equal(JSON.stringify(untag(recLines(f, /^- auto-cycle paused: /))), JSON.stringify(['- auto-cycle paused: Codex API error: internal_server_error']))
  assert.ok(calls(f).some((c) => c[0] === 'notification' && body(c).startsWith('Codex API error: internal_server_error')), JSON.stringify(calls(f)))
})

test('1d2: watch-idle, a turn ended on the prose answer alpha, herdr reading done: the one paused line session idle, waiting for you', async () => {
  const f = project('watch-idle')
  const t = rollout(f, 'y1', F.TUI_TURN)
  shim(f, { session: 'y1', status: 'done' })
  hook('dctr-cycle.mjs', f, as(F.STOP_MAIN, f, 'y1', t, { last_assistant_message: 'alpha' }))
  await watcher(f, 'y1', t, Buffer.byteLength(jl(F.TUI_TURN.slice(0, 2))))
  assert.equal(JSON.stringify(untag(recLines(f, /^- auto-cycle paused: /))), JSON.stringify(['- auto-cycle paused: session idle, waiting for you']))
})

// A session whose Stop reaches the live-work step (warned, its latch, herdr naming it): the real Stop runs first, as
// Codex runs it before writing the turn's task_complete, and persists that it held.
function heldProject(name, id) {
  const f = project(name, { lines: [`- auto-cycle: warned ${id} 10000`] })
  warnedLatch(id)
  shim(f, { session: id })
  return f
}
const stopNow = (f, id, t, more = {}) => hook('dctr-cycle.mjs', f, as(F.STOP_BG, f, id, t, more), { DCTR_TYPER_SCRIPT: stub, STUB_LOG: path.join(f.dir, 'typer.log') })

test('1d3: watch-bg, a Stop for v1 held on work under the suite\'s Codex: after its first poll the watcher has handed nothing on; once the work exits it hands on one Stop for v1 with last message started and stop_hook_active false', async () => {
  const f = heldProject('watch-bg', 'v1')
  const t = rollout(f, 'v1', F.BG_RUNNING)
  const w = work()
  stopNow(f, 'v1', t)
  const log = path.join(f.dir, 'events.log')
  const g0 = gets(f)
  const run = watcher(f, 'v1', t, Buffer.byteLength(jl(F.BG_RUNNING.slice(0, 2))), { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: log }, F.STOP_BG.turn_id)
  const wasPolled = await polled(f, g0)
  const before = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : ''
  fs.appendFileSync(t, jl(F.BG_DONE))
  await w.end()
  await run
  const ev = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(wasPolled, true)
  assert.equal(before, '')
  assert.equal(ev[0]?.hook_event_name, 'Stop', JSON.stringify(ev))
  assert.equal(ev[0].last_assistant_message, 'started')
  assert.equal(ev[0].stop_hook_active, false)
  assert.equal(ev[0].session_id, 'v1')
})

// Standards R4-N2, the watcher's half: Codex's helpers, the hook and the watcher carry an inherited CODEX_SESSION_ID.
test('1d13: watch-inherited, a Stop for v9 held on real work with a helper, the hook and the watcher carrying the inherited CODEX_SESSION_ID: held true, and once the work exits the watcher hands on a Stop', async () => {
  const f = heldProject('watch-inherited', 'v9')
  const t = rollout(f, 'v9', F.BG_RUNNING)
  const OUTER = { CODEX_SESSION_ID: '01a0eb00-0000-7000-8000-0000000000aa' }
  const helper = track(idle({ ...baseEnv, ...OUTER }))
  const w = work()
  hook('dctr-cycle.mjs', f, as(F.STOP_BG, f, 'v9', t), { DCTR_TYPER_SCRIPT: stub, STUB_LOG: path.join(f.dir, 'typer.log'), ...OUTER })
  const wasHeld = readJson(stopHeldFile('v9'))
  const log = path.join(f.dir, 'events.log')
  const run = watcher(f, 'v9', t, Buffer.byteLength(jl(F.BG_RUNNING.slice(0, 2))), { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: log, ...OUTER }, F.STOP_BG.turn_id)
  await sleep(300)
  fs.appendFileSync(t, jl(F.BG_DONE))
  await w.end()
  await run
  helper.kill()
  assert.equal(wasHeld?.held, true, JSON.stringify(wasHeld))
  assert.equal(events(log)[0]?.hook_event_name, 'Stop', JSON.stringify(events(log)))
})

// E10H-R2-B2, the order Codex writes (probe B5b): the Stop reads the rollout before its task_complete and holds; the
// terminal's completion lands next, the task_complete after it, so the rollout then shows nothing running.
test('1d6: watch-bg-between, the terminal finishing between the Stop\'s read and the task_complete: held true, and the watcher hands on a Stop with last message started and STOP_BG\'s turn', async () => {
  const f = heldProject('watch-bg-between', 'v2')
  const t = rollout(f, 'v2', F.BG_RUNNING.slice(0, -1))
  const w = work()
  stopNow(f, 'v2', t)
  const wasHeld = readJson(stopHeldFile('v2'))
  await w.end()
  fs.appendFileSync(t, jl(F.BG_DONE, F.BG_RUNNING.at(-1)))
  const log = path.join(f.dir, 'events.log')
  await watcher(f, 'v2', t, Buffer.byteLength(jl(F.BG_RUNNING.slice(0, 2))), { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: log }, F.STOP_BG.turn_id)
  const ev = events(log)
  assert.equal(wasHeld?.held, true, JSON.stringify(wasHeld))
  assert.equal(ev[0]?.hook_event_name, 'Stop', JSON.stringify(ev))
  assert.equal(ev[0].last_assistant_message, 'started')
  assert.equal(ev[0].turn_id, F.STOP_BG.turn_id)
})

// E10H-R2-B2 for a live gate (red team R2-N2): the red team's marker with no result file, a turn ended on the ready line.
test('1d8: watch-gate, a Stop for v3 held on the red-team gate with no result file, on the ready line: after its first poll nothing handed on; once the result file exists exactly one Stop for turn-v3', async () => {
  const f = heldProject('watch-gate', 'v3')
  const out = path.join(f.dir, 'red-team.out')
  write(path.join(stateDir('v3'), 'seats', 'dctr-gate-1.json'), JSON.stringify({ ...F.REDTEAM_MARKER, file: out }))
  const readyTurn = F.TUI_TURN.map((l) => l.replace('"last_agent_message":"alpha"', '"last_agent_message":"Handoff written.\\nauto-cycle: ready"'))
  const t = rollout(f, 'v3', readyTurn)
  stopNow(f, 'v3', t, { turn_id: 'turn-v3', last_assistant_message: READY })
  const log = path.join(f.dir, 'events.log')
  const g0 = gets(f)
  // The watcher's Codex root is an idle process with no children, not the suite: a suite child live at poll 1 can read
  // blind, hold that poll, and land an early Stop after the read below.
  const root = track(idle(baseEnv))
  const run = watcher(f, 'v3', t, 0, { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: log }, 'turn-v3', { pid: root.pid, start: null })
  const wasPolled = await polled(f, g0)
  const before = events(log)
  // Ruling R1 (2026-11-05): where DCTR_DEBUG_LOG is set, record what this read saw and what the same read sees 2 s
  // later, so a late write from the watcher's child shows. It changes no verdict.
  const debug = process.env.DCTR_DEBUG_LOG
  const late = debug ? await new Promise((r) => { setTimeout(() => r(events(log).length), 2000) }) : null
  write(`${out}.result`, 'exit=0\n')
  await run
  root.kill()
  const ev = events(log)
  if (debug) fs.appendFileSync(debug, `${JSON.stringify({ tree: path.basename(import.meta.dirname), polled: wasPolled, before: before.length, late, after: ev.length })}\n`)
  assert.equal(wasPolled, true)
  assert.equal(before.length, 0, JSON.stringify(before))
  assert.equal(ev.length, 1, JSON.stringify(ev))
  assert.equal(ev[0].hook_event_name, 'Stop')
  assert.equal(ev[0].turn_id, 'turn-v3')
})

// E10H-R3-B4 point 3, on probe B5 run 1 (P3-B1): the cell whose output reports "running" and that nothing in the rollout
// ever ends. Derived: its task_complete ends on the ready line (the capture ends "started").
const B5_TURN = '01a0e95a-6186-7120-8a91-6828965a9158'
const b5Lines = F.CELL_RUNNING.map((l) => l.replace('"last_agent_message":"started"', `"last_agent_message":${JSON.stringify(READY)}`))
test('1d11: watch-b5, probe B5 run 1 on the ready line with its loop under the suite\'s Codex: held true for B5\'s turn, no typer after the first poll; once the loop exits one typer launch for v6 told host codex; no paused line', async () => {
  const f = heldProject('watch-b5', 'v6')
  const t = rollout(f, 'v6', b5Lines)
  const w = work()
  stopNow(f, 'v6', t, { turn_id: B5_TURN, last_assistant_message: READY })
  const wasHeld = readJson(stopHeldFile('v6'))
  const log = path.join(f.dir, 'typer.log')
  const g0 = gets(f)
  const run = watcher(f, 'v6', t, 0, { DCTR_TYPER_SCRIPT: stub, STUB_LOG: log }, B5_TURN)
  const wasPolled = await polled(f, g0)
  const before = fs.existsSync(log)
  fs.appendFileSync(t, jl(F.CELL_DONE))
  await w.end()
  await run
  await until(() => hasLine(log))
  const launches = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []
  assert.equal(wasPolled, true)
  assert.equal(wasHeld?.turn, B5_TURN, JSON.stringify(wasHeld))
  assert.equal(wasHeld.held, true)
  assert.equal(before, false)
  assert.equal(launches.length, 1, JSON.stringify(launches))
  assert.equal(launches[0].session, 'v6')
  assert.equal(launches[0].host, 'codex')
  assert.equal(recLines(f, /paused/).length, 0)
})

test('1d12: watch-unknown, a held Stop whose Codex process (pid 999999999) is gone: the one paused line naming it, a notification whose body ends in the /clear and typed-resume action; a later turn\'s Stop persists held false for a-later-turn', async () => {
  const f = heldProject('watch-unknown', 'v7')
  const t = rollout(f, 'v7', b5Lines)
  const w = work()
  stopNow(f, 'v7', t, { turn_id: B5_TURN, last_assistant_message: READY })
  const wasHeld = readJson(stopHeldFile('v7'))
  await w.end()
  await watcher(f, 'v7', t, 0, {}, B5_TURN, { pid: 999999999, start: null })
  const paused = recLines(f, /paused/)
  stopNow(f, 'v7', t, { turn_id: 'a-later-turn', last_assistant_message: READY })
  const later = readJson(stopHeldFile('v7'))
  const UNKNOWN_LINE = '- auto-cycle paused: could not tell whether background work is still running: the Codex process is gone'
  assert.equal(wasHeld?.held, true, JSON.stringify(wasHeld))
  assert.equal(JSON.stringify(paused), JSON.stringify([UNKNOWN_LINE]))
  assert.ok(calls(f).some((c) => c[0] === 'notification' && body(c) === `${UNKNOWN_LINE.slice('- auto-cycle paused: '.length)}. check the pane for work still running, then /clear and type resume by hand`), JSON.stringify(notes(f)))
  assert.equal(later?.turn, 'a-later-turn', JSON.stringify(later))
  assert.equal(later.held, false)
})

test('1d9: watch-other-session, herdr naming someone-else in the pane: nothing handed on, and v4\'s hook log says herdr names another session in the pane', async () => {
  const f = project('watch-other-session')
  shim(f, { session: 'someone-else', status: 'done' })
  const log = path.join(f.dir, 'events.log')
  await watcher(f, 'v4', rollout(f, 'v4', F.TUI_TURN), 0, { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: log })
  assert.ok(!fs.existsSync(log))
  assert.ok(hookLog('v4').includes('exit: herdr names another session in the pane'), hookLog('v4'))
})

test('1d10: watch-stale-held, a held fact for an-earlier-turn while the watcher follows this-turn, ended idle: one Notification of type idle_prompt, no Stop', async () => {
  const f = project('watch-stale-held')
  shim(f, { session: 'v5', status: 'done' })
  write(stopHeldFile('v5'), JSON.stringify({ turn: 'an-earlier-turn', held: true, at: 1 }))
  const log = path.join(f.dir, 'events.log')
  await watcher(f, 'v5', rollout(f, 'v5', F.TUI_TURN), 0, { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: log }, 'this-turn')
  const ev = events(log)
  assert.equal(ev.length, 1, JSON.stringify(ev))
  assert.equal(ev[0].hook_event_name, 'Notification')
  assert.equal(ev[0].notification_type, 'idle_prompt')
})

// E10-R29: a turn whose provider stopped answering never ends and its rollout stops growing (STALLED_TURN, the live
// capture, after PRIOR_TURN_0160, the turn before it in the same rollout).
const STALL_WT = JSON.stringify({ poll: 20, idle: 150, max: 5000, stall: 1000 })
const STALLED_TURN_ID = '01a0ffe0-587c-76a3-a313-2a8c1e489946', API_ERROR_TURN = '01a0ffe0-5b97-7ad0-ab97-d90c427ed20a'
const STALL_LINE = '- auto-cycle paused: Codex API error: turn stalled, no rollout write for 1 s with the turn unfinished'
const stallFrom = Buffer.byteLength(jl(F.PRIOR_TURN_0160, F.STALLED_TURN.slice(0, 2)))
test('1d17: watch-stall, an unfinished turn whose rollout has not grown for the 1 s stall time: the one paused line naming the stall, and one notification whose body starts with it', async () => {
  const f = project('watch-stall')
  shim(f, { session: 's1', status: 'working' })
  const t = rollout(f, 's1', [F.PRIOR_TURN_0160, F.STALLED_TURN])
  await watcher(f, 's1', t, stallFrom, { DCTR_WATCH_TIMES: STALL_WT })
  const n = notes(f)
  assert.equal(JSON.stringify(untag(recLines(f, /^- auto-cycle paused: /))), JSON.stringify([STALL_LINE]))
  assert.equal(n.length, 1, JSON.stringify(n))
  assert.ok(body(n[0]).startsWith(STALL_LINE.slice('- auto-cycle paused: '.length)), JSON.stringify(n))
})

test('1d18: watch-stall-contained, the same stalled turn with DCTR_VIEW_REQUEST_DIR set and no pane: the same paused line, herdr called zero times', async () => {
  const f = project('watch-stall-contained')
  shim(f, { session: 's2', status: 'working' })
  const t = rollout(f, 's2', [F.PRIOR_TURN_0160, F.STALLED_TURN])
  await watcher(f, 's2', t, stallFrom, { DCTR_WATCH_TIMES: STALL_WT, DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'views') }, null, undefined, null)
  assert.equal(JSON.stringify(untag(recLines(f, /^- auto-cycle paused: /))), JSON.stringify([STALL_LINE]))
  assert.equal(calls(f).length, 0, JSON.stringify(calls(f)))
})

// Each append moves the rollout's mtime every 100 ms for 5 s, against a 2 s stall time, then a provider error ends it.
test('1d19: watch-grow, a rollout appended every 100 ms for 5 s with a 2 s stall time, then ended by a provider 500: one StopFailure, error internal_server_error', async () => {
  const f = project('watch-grow')
  shim(f, { session: 's3', status: 'working' })
  const t = rollout(f, 's3', [F.PRIOR_TURN_0160, F.STALLED_TURN])
  const grower = setInterval(() => fs.appendFileSync(t, jl(F.STALLED_TURN.at(-1))), 100)
  // API_ERROR's provider-500 completion with its turn id swapped for the growing turn's, so it ends the turn being watched.
  setTimeout(() => { clearInterval(grower); fs.appendFileSync(t, jl(F.API_ERROR.at(-1).replaceAll(API_ERROR_TURN, STALLED_TURN_ID))) }, 5000)
  const log = path.join(f.dir, 'events.log')
  await watcher(f, 's3', t, stallFrom, { DCTR_WATCH_TIMES: JSON.stringify({ poll: 20, idle: 150, max: 60000, stall: 2000 }), DCTR_CYCLE_SCRIPT: stub, STUB_LOG: log })
  clearInterval(grower)
  const ev = events(log)
  assert.equal(ev.length, 1, JSON.stringify(ev))
  assert.equal(ev[0].hook_event_name, 'StopFailure')
  assert.equal(ev[0].error, 'internal_server_error')
})

let wsmT, wsmMtime
test('1d20: watch-stall-mtime, an unfinished turn last written two minutes ago, a 60 s stall time and a 3 s longest watch: one StopFailure naming the stall for 60 s', async () => {
  const f = project('watch-stall-mtime')
  shim(f, { session: 's4', status: 'working' })
  wsmT = rollout(f, 's4', [F.PRIOR_TURN_0160, F.STALLED_TURN])
  const old = (Date.now() - 120000) / 1000
  fs.utimesSync(wsmT, old, old)
  wsmMtime = fs.statSync(wsmT).mtimeMs
  done.add('1d20')
  const log = path.join(f.dir, 'events.log')
  await watcher(f, 's4', wsmT, stallFrom, { DCTR_WATCH_TIMES: JSON.stringify({ poll: 20, idle: 150, max: 3000, stall: 60000 }), DCTR_CYCLE_SCRIPT: stub, STUB_LOG: log })
  const ev = events(log)
  assert.equal(ev.length, 1, JSON.stringify(ev))
  assert.equal(ev[0].hook_event_name, 'StopFailure')
  assert.match(ev[0].error, /turn stalled, no rollout write for 60 s/)
})

test('3d20: without the watcher, 1d20\'s rollout mtime is at least 119 s old, and past the watcher\'s start it holds no task_complete or turn_aborted', () => {
  need('1d20')
  assert.ok(Date.now() - wsmMtime >= 119000, String(wsmMtime))
  assert.ok(!/"task_complete"|"turn_aborted"/.test(fs.readFileSync(wsmT, 'utf8').slice(stallFrom)))
})

const GONE_WT = JSON.stringify({ poll: 20, idle: 150, max: 8000 })
test('1d5: watch-gone, herdr answering pane_not_found on an ended turn with an 8 s longest watch: q4\'s hook log says the pane is gone, it exits within 6 s, nothing handed on', async () => {
  const f = project('watch-gone')
  shim(f, { gone: true })
  const t0 = Date.now()
  await watcher(f, 'q4', rollout(f, 'q4', F.TUI_TURN), 0, { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: path.join(f.dir, 'events.log'), DCTR_WATCH_TIMES: GONE_WT })
  const ms = Date.now() - t0
  assert.ok(hookLog('q4').includes('exit: the pane is gone'), hookLog('q4'))
  assert.ok(ms < 6000, `${ms}ms`)
  assert.ok(!fs.existsSync(path.join(f.dir, 'events.log')))
})

// E10H-B9: the TUI closed mid-turn, so the turn never ends; the watcher must still notice its pane is gone.
test('1d7: watch-gone-midturn, herdr answering pane_not_found on a turn with no task_complete, 8 s longest watch: q5\'s hook log says the pane is gone, it exits within 6 s, nothing handed on', async () => {
  const f = project('watch-gone-midturn')
  shim(f, { gone: true })
  const t0 = Date.now()
  await watcher(f, 'q5', rollout(f, 'q5', F.TUI_TURN.filter((l) => !l.includes('"task_complete"'))), 0, { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: path.join(f.dir, 'events.log'), DCTR_WATCH_TIMES: GONE_WT })
  const ms = Date.now() - t0
  assert.ok(hookLog('q5').includes('exit: the pane is gone'), hookLog('q5'))
  assert.ok(ms < 6000, `${ms}ms`)
  assert.ok(!fs.existsSync(path.join(f.dir, 'events.log')))
})

// R4-N2: the session ended (SessionEnd removed its state dir) while its watcher still ran; the watcher then found its
// pane gone and logged its exit, which must not re-create the dir.
test('1d14: watch-after-end, q6\'s state dir appears, is removed, then the pane is gone: the watcher exits and the state dir is not made again', async () => {
  const f = project('watch-after-end')
  shim(f, { session: 'q6', status: 'working' })
  const run = watcher(f, 'q6', rollout(f, 'q6', F.TUI_TURN.filter((l) => !l.includes('"task_complete"'))), 0, { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: path.join(f.dir, 'events.log'), DCTR_WATCH_TIMES: GONE_WT })
  // Waited for, never slept on: on a loaded host the watcher's first log line, which makes the dir, comes later than any fixed sleep.
  const started = await (async () => { for (const end = Date.now() + 30000; Date.now() < end; await sleep(50)) if (fs.existsSync(stateDir('q6'))) return true; return false })()
  fs.rmSync(stateDir('q6'), { recursive: true, force: true })
  shim(f, { gone: true })
  await run
  assert.equal(started, true)
  assert.ok(!fs.existsSync(stateDir('q6')))
})

test('1d4: watch-new (TUI_TURN then TUI_COMPACT\'s new turn), watch-off (auto-cycle off, API_ERROR) and watch-ready (a turn ended on the ready line): none hands anything on', async () => {
  const wn = project('watch-new')
  const wnLog = path.join(wn.dir, 'events.log')
  await watcher(wn, 'q1', rollout(wn, 'q1', [F.TUI_TURN, F.TUI_COMPACT]), 0, { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: wnLog })
  const wo = project('watch-off', { on: '- auto-cycle: off' })
  const woLog = path.join(wo.dir, 'events.log')
  await watcher(wo, 'q2', rollout(wo, 'q2', F.API_ERROR), 0, { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: woLog })
  const wr = project('watch-ready')
  const wrLog = path.join(wr.dir, 'events.log')
  await watcher(wr, 'q3', rollout(wr, 'q3', F.TUI_TURN.map((l) => l.replace('"last_agent_message":"alpha"', '"last_agent_message":"auto-cycle: ready"'))), 0, { DCTR_CYCLE_SCRIPT: stub, STUB_LOG: wrLog })
  assert.ok(!fs.existsSync(wnLog))
  assert.ok(!fs.existsSync(woLog))
  assert.ok(!fs.existsSync(wrLog))
})

// ---------------------------------------------------------------- clause 1e: the typer on Codex

// Pane texts are codex-cli 0.160.0 reads (PANE_0160_*): before the /clear, after it, and a draft typed after it. The
// shim runs the real prompt gate on every resume line.
const OLD = '01a0e972-9d87-7ff1-be2f-23687e355bc9'
const TT = JSON.stringify({ poll: 20, idle: 150, restore: 400, session: 400, firstTurn: 300 })
/** One typer run on a project warned and ready for OLD, the shim staged with `st` over the defaults. */
function typerCase(name, st = {}, env = {}) {
  const f = project(`typer-${name}`, { lines: [`- auto-cycle: warned ${OLD} 10000`, '- auto-cycle: ready'] })
  const caseTmp = path.join(f.dir, 'tmp'); fs.mkdirSync(caseTmp)
  const old = rollout(f, OLD, F.TUI_TURN), newT = path.join(f.dir, 'sessions', 'rollout-2026-09-28T19-17-00-new.jsonl')
  write(newT, '')
  const restorePath = path.join(caseTmp, 'dctr-autocycle', 'pane-wX_p1.restored'), gatedPath = path.join(caseTmp, 'dctr-autocycle', 'pane-wX_p1.gated')
  if (st.staleGated) write(gatedPath, JSON.stringify({ session_id: OLD, at: 1 }))
  const stagedGated = readJson(gatedPath)
  shim(f, { session: OLD, newSession: 'new-1', status: 'done', before: F.PANE_0160_BEFORE, after: F.PANE_0160_CLEARED, onResume: 'write', restoreFile: restorePath, newTranscript: newT, oldTranscript: old,
    gateScript: path.join(here, 'dctr-promptgate.mjs'), ups: { ...F.UPS_RESUME_0160, cwd: f.proj }, ...st })
  const args = { pane: 'wX:p1', session: OLD, transcript: old, length: fs.statSync(old).size, record: f.record, hash: 'h0', project: f.proj, n: 1, phase: 'e10-fixture', stopAt: Date.parse('2026-09-28T18:53:00Z'), keyLine: 6, host: 'codex' }
  const r = spawnSync('node', [path.join(here, 'dctr-typer.mjs'), JSON.stringify(args)], { env: { ...baseEnv, TMPDIR: caseTmp, SHIM_LOG: f.shimLog, SHIM_STATE: f.shimState, DCTR_TYPER_TIMES: TT, ...env }, encoding: 'utf8', timeout: 20000, killSignal: 'SIGKILL' })
  if (r.error) throw r.error
  if (r.signal) throw new Error(`the typer was killed by ${r.signal}`)
  const runs = calls(f).filter((c) => c[1] === 'run')
  const gate = readJson(f.shimState)?.gate || []
  const gated = readJson(gatedPath)
  const turn = fs.readFileSync(newT, 'utf8').includes('"Resuming."')
  return { ...f, code: r.status, calls: calls(f), sends: `${runs.filter((c) => c[3] === '/clear').length},${runs.filter((c) => c[3] === CODEX_RESUME_LINE).length}`,
    paused: recLines(f, /^- auto-cycle paused: /), cycled: recLines(f, /^- auto-cycle: cycle /), otherSends: runs.filter((c) => c[3] !== '/clear' && c[3] !== CODEX_RESUME_LINE),
    gate, gated, turn, stagedGated }
}
const td = (c) => `code ${c.code} sends ${c.sends} paused ${JSON.stringify(c.paused)} cycled ${JSON.stringify(c.cycled)} gate ${JSON.stringify(c.gate)} turn ${c.turn} calls ${JSON.stringify(c.calls.map((x) => x.slice(0, 2).join(' ')))}`
const R16 = ['- auto-cycle paused: auto-cycle stopped: you typed in this pane']

let tNormal, tStale
test('1e: typer normal, a /clear that took: a pane read before the /clear, /clear once, a read before the resume line, the resume line once, the gate passing it in new-1, a turn, the line cycle 1 tree h0, no pause, no gated marker', () => {
  tNormal = typerCase('normal')
  done.add('1e')
  const iClear = tNormal.calls.findIndex((c) => c[1] === 'run' && c[3] === '/clear'), iResume = tNormal.calls.findIndex((c) => c[1] === 'run' && c[3] === CODEX_RESUME_LINE)
  assert.equal(tNormal.sends, '1,1', td(tNormal))
  assert.equal(tNormal.otherSends.length, 0)
  assert.equal(JSON.stringify(tNormal.cycled), JSON.stringify(['- auto-cycle: cycle 1 tree h0']))
  assert.equal(tNormal.paused.length, 0)
  assert.equal(JSON.stringify(tNormal.gate), '[{"session":"new-1","verdict":"pass","code":0}]')
  assert.equal(tNormal.turn, true)
  assert.equal(tNormal.gated, null)
  assert.ok(tNormal.calls.slice(0, iClear).some((c) => c[1] === 'read'))
  assert.ok(tNormal.calls.slice(iClear, iResume).some((c) => c[1] === 'read'))
})

test('1e2: typer notake, a /clear that did not take: sends 1,1, the gate blocking in OLD, no turn, a gated marker for OLD, no cycle line, paused R18 naming OLD, nothing else sent', () => {
  const c = typerCase('notake', { clearTakes: false })
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.gate), `[{"session":"${OLD}","verdict":"block","code":0}]`)
  assert.equal(c.turn, false)
  assert.equal(c.gated?.session_id, OLD)
  assert.equal(c.cycled.length, 0)
  assert.equal(JSON.stringify(c.paused), JSON.stringify([`- auto-cycle paused: /clear did not take: session ${OLD} still running`]))
  assert.equal(c.otherSends.length, 0)
})

test('1e3: typer norestore, the resume sent in the new chat with no restore file written: sends 1,1, the gate blocking in new-1, paused cleared, but the new session did not start doctrine, one cycle line', () => {
  const c = typerCase('norestore', { onResume: 'none' })
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.gate), '[{"session":"new-1","verdict":"block","code":0}]')
  assert.equal(JSON.stringify(c.paused), JSON.stringify(['- auto-cycle paused: cleared, but the new session did not start doctrine']))
  assert.equal(c.cycled.length, 1)
})

test('1e4: typer readfail, the pane read failing before the /clear: sends 0,0, paused could not type into the pane: herdr could not read the pane', () => {
  const c = typerCase('readfail', { readFails: true })
  assert.equal(c.sends, '0,0', td(c))
  assert.equal(JSON.stringify(c.paused), JSON.stringify(['- auto-cycle paused: could not type into the pane: herdr could not read the pane']))
})

test('1e5: typer focus, the pane focused for the first 3 gets: sends 1,1 after more than 3 gets, no pause', () => {
  const c = typerCase('focus', { focusedGets: 3 })
  assert.equal(c.sends, '1,1', td(c))
  assert.ok(c.calls.filter((x) => x[1] === 'get').length > 3)
  assert.equal(c.paused.length, 0)
})

test('1e6: typer contained, DCTR_VIEW_REQUEST_DIR set: herdr called zero times, sends 0,0', () => {
  const c = typerCase('contained', {}, { DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'views') })
  assert.equal(c.calls.length, 0, td(c))
  assert.equal(c.sends, '0,0')
})

test('1e15: typer stale-gated, a gated marker for OLD left from an earlier cycle: sends 1,1, no pause', () => {
  tStale = typerCase('stale-gated', { staleGated: true })
  done.add('1e15')
  assert.equal(tStale.sends, '1,1', td(tStale))
  assert.equal(tStale.paused.length, 0)
})

test('1e7: typer draft, a draft in the new chat\'s composer after the /clear: sends 1,0, paused R16, nothing else sent', () => {
  const c = typerCase('draft', { after: F.PANE_0160_DRAFT })
  assert.equal(c.sends, '1,0', td(c))
  assert.equal(JSON.stringify(c.paused), JSON.stringify(R16))
  assert.equal(c.otherSends.length, 0)
})

test('1e8: typer started, the user submitted hello there in the new chat before the resume line: sends 1,0, paused R16', () => {
  const SUBMITTED = F.PANE_0160_CLEARED.replace('› Ask Codex to do anything', '› hello there\n\n• Hi.\n\n› Ask Codex to do anything')
  const c = typerCase('started', { after: SUBMITTED, userStarts: true })
  assert.equal(c.sends, '1,0', td(c))
  assert.equal(JSON.stringify(c.paused), JSON.stringify(R16))
})

test('1e16: typer start-at-clear, SessionStart fired at the /clear: sends 1,1, no pause, one cycle line, the gate passing in new-1, a turn', () => {
  const c = typerCase('start-at-clear', { startAtClear: true })
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(c.paused.length, 0)
  assert.equal(c.cycled.length, 1)
  assert.equal(JSON.stringify(c.gate), '[{"session":"new-1","verdict":"pass","code":0}]')
  assert.equal(c.turn, true)
})

// The new chat's rollout opening with the AGENTS.md block Codex injects (AGENTS_MD_TURN's real line) before the resume line.
test('1e9: typer agents, the new chat opening with the injected AGENTS.md block: sends 1,1, no pause, one cycle line', () => {
  const c = typerCase('agents', { firstLines: [F.AGENTS_MD_TURN[1]] })
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(c.paused.length, 0)
  assert.equal(c.cycled.length, 1)
})

// E10-D28: after a /clear that took, codex-cli 0.160.0's pane reads blank (PANE_0160_BLANK) before the new chat is drawn.
test('1e19: typer blank-then-composer, five blank reads after the /clear, then the empty composer: sends 1,1, no pause, one cycle line, a turn, nothing else sent', () => {
  const c = typerCase('blank-then-composer', { blankReads: Array(5).fill(F.PANE_0160_BLANK) })
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(c.paused.length, 0)
  assert.equal(c.cycled.length, 1)
  assert.equal(c.turn, true)
  assert.equal(c.otherSends.length, 0)
})

test('1e20: typer blank-stays, the pane blank past the session bound after the /clear: sends 1,0, paused the pane showed no composer within 30 s, nothing else sent, more than 3 reads', () => {
  const c = typerCase('blank-stays', { blankStays: F.PANE_0160_BLANK })
  assert.equal(c.sends, '1,0', td(c))
  assert.equal(JSON.stringify(c.paused), JSON.stringify(['- auto-cycle paused: could not type into the pane: the pane showed no composer within 30 s']))
  assert.equal(c.otherSends.length, 0)
  assert.ok(c.calls.filter((x) => x[1] === 'read').length > 3)
})

// The absent clock restarts when a composer shows: the pane focused through RESET.focus polls, RESET.before blank
// reads, the empty composer once, then RESET.after blank reads; 3j checks the arithmetic.
const RESET = { focus: 25, before: 12, after: 15 }
const RESET_SEQ = [...Array(RESET.before).fill(F.PANE_0160_BLANK), F.PANE_0160_BEFORE, ...Array(RESET.after).fill(F.PANE_0160_BLANK)]
test('1e21: typer blank-reset, 12 blank reads, the composer, 15 blank reads, focused through 25 gets: sends 1,1, no pause, nothing else sent, 29 reads before the /clear', () => {
  const c = typerCase('blank-reset', { focusedGets: RESET.focus, readSeq: RESET_SEQ })
  const reads = c.calls.slice(0, c.calls.findIndex((x) => x[1] === 'run' && x[3] === '/clear')).filter((x) => x[1] === 'read').length
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(c.paused.length, 0)
  assert.equal(c.otherSends.length, 0)
  assert.equal(reads, RESET_SEQ.length + 1, `staged ${RESET_SEQ.length}; ${td(c)}`)
})

// E10H-R4-B1: every Codex send checks the composer. Derived pane texts: PANE_0160_BEFORE with a draft in its composer;
// PANE_0160_CLEARED after the resume line was submitted and interrupted (INTERRUPTED_LINE, probe B6's pane) above a draft.
const DRAFT_BEFORE = F.PANE_0160_BEFORE.replace('› Ask Codex to do anything', '› my own draft')
const RETRY_DRAFT = F.PANE_0160_CLEARED.replace('› Ask Codex to do anything', `› ${CODEX_RESUME_LINE}\n\n\n${F.INTERRUPTED_LINE}\n\n\n› my own draft`)
test('1e10: typer interrupted, the resume turn interrupted before its first answer with a draft left: sends 1,1, paused R16, nothing else sent, one cycle line', () => {
  const c = typerCase('interrupted', { onResume: 'abort', abortLines: F.RESUME_ABORTED, afterResume: RETRY_DRAFT })
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.paused), JSON.stringify(R16))
  assert.equal(c.otherSends.length, 0)
  assert.equal(c.cycled.length, 1)
})

test('1e11: typer retry-draft, no first turn within the wait and a draft in the composer: sends 1,1, paused R16, nothing else sent', () => {
  const c = typerCase('retry-draft', { onResume: 'silent', afterResume: RETRY_DRAFT })
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.paused), JSON.stringify(R16))
  assert.equal(c.otherSends.length, 0)
})

test('1e13: typer interrupted-empty, the resume turn interrupted with the composer left empty: sends 1,1, paused R16, nothing else sent', () => {
  const c = typerCase('interrupted-empty', { onResume: 'abort', abortLines: F.RESUME_ABORTED, afterResume: RETRY_DRAFT.replace('› my own draft', '› Ask Codex to do anything') })
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.paused), JSON.stringify(R16))
  assert.equal(c.otherSends.length, 0)
})

test('1e12: typer clear-draft, a draft in the composer before the /clear: sends 0,0, paused R16, nothing else sent', () => {
  const c = typerCase('clear-draft', { before: DRAFT_BEFORE, after: DRAFT_BEFORE })
  assert.equal(c.sends, '0,0', td(c))
  assert.equal(JSON.stringify(c.paused), JSON.stringify(R16))
  assert.equal(c.otherSends.length, 0)
})

// S2, E8-D15 K3 through the table: two Stop entries, the second blocking the Stop of a turn ended on the ready line. The
// doctrine's launches the real typer; Codex writes the block reason and the continuation's answer (BLOCK_CONTINUATION,
// timestamps rewritten to now), herdr reads the pane working until the next Stop, which carries stop_hook_active true.
test('1e17: blocked, a Stop for k1 on the ready line launching the real typer, then the continuation\'s Stop with stop_hook_active true: no pause after 1.2 s, exit 0, no send, the one paused line another Stop hook kept the session running, the typer logging its abort', async () => {
  const bk = project('blocked', { lines: ['- auto-cycle: warned k1 10000'] })
  warnedLatch('k1')
  shim(bk, { session: 'k1', status: 'working', before: F.NARROW_BEFORE })
  const bkT = rollout(bk, 'k1', F.TUI_TURN)
  // The typer's clock counts polls, never wall time: an idle grace of five polls is passed well inside the wait below.
  const bkEnv = { DCTR_TYPER_TIMES: JSON.stringify({ poll: 20, idle: 100, restore: 400, session: 400, firstTurn: 300 }) }
  const bkStop = (more) => hook('dctr-cycle.mjs', bk, as(F.STOP_MAIN, bk, 'k1', bkT, more), bkEnv)
  const bk1 = bkStop({ last_assistant_message: 'auto-cycle: ready', stop_hook_active: false })
  fs.appendFileSync(bkT, jl(F.BLOCK_CONTINUATION.map((l) => JSON.stringify({ ...JSON.parse(l), timestamp: new Date().toISOString() }))))
  await sleep(1200)
  const mid = recLines(bk, /^- auto-cycle paused: /)
  const bk2 = bkStop({ last_assistant_message: 'kit-blocker acknowledged.', stop_hook_active: true })
  shim(bk, { session: 'k1', status: 'done', before: F.NARROW_BEFORE })
  // Until the typer logs how it ended (abort, pause, or a send), at most 10 s, so a loaded host only slows the case.
  for (let i = 0; i < 100 && !/auto-cycle typer: (abort|paused|pause not written|sent)/.test(hookLog('k1')); i++) await sleep(100)
  const runs = calls(bk).filter((c) => c[1] === 'run'), log = hookLog('k1')
  assert.ok(sysMsg(bk1).includes(LAUNCH_MESSAGE), bk1.out)
  assert.equal(mid.length, 0, JSON.stringify(mid))
  assert.equal(bk2.code, 0, bk2.err)
  assert.equal(runs.length, 0, JSON.stringify(runs))
  assert.equal(JSON.stringify(recLines(bk, /^- auto-cycle paused: /)), JSON.stringify(['- auto-cycle paused: could not cycle: another Stop hook kept the session running']))
  assert.match(log, /auto-cycle typer: abort: a paused line was written since the claim/)
})

// ---------------------------------------------------------------- clause 1g: processListing and psProcs

// Standards R4-N1: processListing against this process's own stat and a real zombie: sh execs into sleep and never reaps
// the `true` it started. proc(5): after "(comm) " come field 3, the state, and field 22, the start time in clock ticks.
// The zombie is found with ps(1), not the listing; macOS, with no /proc, has the listing read ps.
const hasProc = fs.existsSync('/proc/self/stat')
let psZ, selfFields, selfLstart, me, zom, zParentPid
const listingSetup = async () => {
  const zParent = track(spawn('sh', ['-c', 'true & exec sleep 5'], { stdio: 'ignore', env: callerEnv, ...LIMIT }))
  zParentPid = zParent.pid
  const psZOf = () => { try { return execFileSync('ps', ['-axo', 'pid=,ppid=,stat='], { encoding: 'utf8', env: callerEnv, ...LIMIT }).split('\n').map((l) => l.trim().split(/\s+/)).filter((r) => r[1] === String(zParent.pid)).map((r) => [r[0], r[2]])[0] || [] } catch { return [] } }
  await until(() => /^Z/.test(psZOf()[1] || ''))
  psZ = psZOf()
  const selfStat = hasProc ? fs.readFileSync('/proc/self/stat', 'utf8') : ''
  selfFields = selfStat.slice(selfStat.lastIndexOf(') ') + 2).split(' ')
  selfLstart = hasProc ? null : Date.parse(execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8', env: { ...callerEnv, LC_ALL: 'C' }, ...LIMIT }).trim()) / 1000
  // 3g and 3g-ps read only psZ, selfFields and selfLstart, read above without the listing.
  done.add('1g')
  const nowList = processListing()
  zParent.kill()
  me = nowList.procs?.find((p) => p.pid === process.pid); zom = nowList.procs?.find((p) => p.pid === Number(psZ[0]))
}

test('1g: with /proc, processListing reads this process as R with stat field 22 as its start, its parent this process\'s parent, and the zombie ps names as Z under its sh parent, started no earlier', { skip: !hasProc && 'no /proc here: 1g-ps runs instead' }, async () => {
  await listingSetup()
  assert.equal(me?.state, 'R', JSON.stringify(me))
  assert.equal(me.start, Number(selfFields[19]))
  assert.equal(me.ppid, process.ppid)
  assert.ok(Number.isInteger(me.start))
  assert.ok(me.start > 0)
  assert.equal(zom?.state, 'Z', `${JSON.stringify(zom)} ps ${JSON.stringify(psZ)}`)
  assert.equal(zom.ppid, zParentPid)
  assert.ok(zom.start >= me.start)
})

test('3g: with /proc, without the listing: ps names one child of the zombie\'s parent, in state Z; this process\'s stat reads R with a positive field 22', { skip: !hasProc && 'no /proc here: 3g-ps runs instead' }, () => {
  need('1g')
  assert.equal(psZ.length, 2, JSON.stringify(psZ))
  assert.match(psZ[1], /^Z/)
  assert.ok(Number(selfFields[19]) > 0)
  assert.equal(selfFields[0], 'R')
})

test('1g-ps: with no /proc, processListing reads this process with ps\'s start time, its parent this process\'s parent, its CODEX_SESSION_ID as the environment\'s or \'\', and the zombie ps names as Z under its sh parent, started no earlier', { skip: hasProc && 'linux: 1g runs instead' }, async () => {
  await listingSetup()
  assert.equal(me?.start, selfLstart, `${JSON.stringify(me)} lstart ${selfLstart}`)
  assert.equal(me.ppid, process.ppid)
  assert.equal(me.session, process.env.CODEX_SESSION_ID ?? '')
  assert.equal(zom?.state, 'Z', `${JSON.stringify(zom)} ps ${JSON.stringify(psZ)}`)
  assert.equal(zom.ppid, zParentPid)
  assert.ok(zom.start >= me.start)
})

test('3g-ps: with no /proc, without the listing: ps names one child of the zombie\'s parent, in state Z, and gives this process a positive whole start time in seconds', { skip: hasProc && 'linux: 3g runs instead' }, () => {
  need('1g')
  assert.equal(psZ.length, 2, JSON.stringify(psZ))
  assert.match(psZ[1], /^Z/)
  assert.ok(Number.isInteger(selfLstart))
  assert.ok(selfLstart > 0)
})

// psProcs on three captured-shape listings (before, -E, after), run on every host so Linux covers the macOS reader:
// 10 carries the session in its environment, 11 is a platform binary ps shows no environment for, 12 has `a=1` among
// its arguments and none in its environment, 13 exited before the -E call and 22 before the after call, 14 is a zombie,
// 15's later rows are another process's (it started later), 16 exec'd between the first two calls, 17's environment
// holds the name twice, 18 and 20 are platform binaries that exec'd into a command that only appends arguments, 21
// exec'd between the last two calls, 23 was born after the first call, 24 is in the after listing only (as the last ps
// is), 25 is a pid a zombie child of pid 1 held before and a worker under Codex holds in the later two calls, and 26
// has no CODEX_SESSION_ID of its own but a NOTE whose value carries the text once (the recorded limit, mac-port-merge Q2).
const PS_PLAIN = [
  '   10     1 S    Thu Oct 22 19:51:11 2026     /Users/u/.local/bin/codex app-server',
  '   11    10 S    Thu Oct  2 09:05:00 2026     /bin/sleep 120',
  '   12    10 R+   Thu Oct 22 19:51:12 2026     dd a=1',
  '   13    10 S    Thu Oct 22 19:51:13 2026     node gone.js',
  '   14    10 Z    Thu Oct 22 19:51:14 2026     (true)',
  '   15    10 S    Thu Oct 22 19:51:15 2026     node old.js',
  '   16    10 S    Thu Oct 22 19:51:16 2026     sh -c exec node w.js',
  '   17    10 S    Thu Oct 22 19:51:17 2026     node w2.js',
  '   18    10 S    Thu Oct 22 19:51:18 2026     /bin/sh',
  '   20    10 S    Thu Oct 22 19:51:20 2026     /bin/dd',
  '   21    10 S    Thu Oct 22 19:51:21 2026     node a.js',
  '   22    10 S    Thu Oct 22 19:51:22 2026     node brief.js',
  '   25     1 Z    Thu Oct 22 19:50:25 2026     (old)',
  '   26    10 S    Thu Oct 22 19:51:26 2026     node note.js',
].join('\n')
const PS_ENV = [
  '   10     1 S    Thu Oct 22 19:51:11 2026     /Users/u/.local/bin/codex app-server HOME=/Users/u CODEX_SESSION_ID=01a0e956-923c',
  '   11    10 S    Thu Oct  2 09:05:00 2026     /bin/sleep 120',
  '   12    10 R+   Thu Oct 22 19:51:12 2026     dd a=1 HOME=/Users/u',
  '   14    10 Z    Thu Oct 22 19:51:14 2026     (true)',
  '   15    10 S    Thu Oct 22 19:52:00 2026     node old.js HOME=/Users/u CODEX_SESSION_ID=x',
  '   16    10 S    Thu Oct 22 19:51:16 2026     node w.js HOME=/x CODEX_SESSION_ID=work',
  '   17    10 S    Thu Oct 22 19:51:17 2026     node w2.js NOTE=example CODEX_SESSION_ID=outer CODEX_SESSION_ID=work',
  '   18    10 S    Thu Oct 22 19:51:18 2026     /bin/sh -c while :; do :; done',
  '   20    10 S    Thu Oct 22 19:51:20 2026     /bin/dd if=/dev/zero',
  '   21    10 S    Thu Oct 22 19:51:21 2026     node a.js HOME=/x CODEX_SESSION_ID=s',
  '   22    10 S    Thu Oct 22 19:51:22 2026     node brief.js HOME=/x',
  '   23    10 S    Thu Oct 22 19:51:23 2026     node born.js HOME=/x CODEX_SESSION_ID=work',
  '   25    10 S    Thu Oct 22 19:52:25 2026     node worker.js HOME=/x CODEX_SESSION_ID=work',
  '   26    10 S    Thu Oct 22 19:51:26 2026     node note.js NOTE=example CODEX_SESSION_ID=work HOME=/x',
].join('\n')
const PS_AFTER = [
  '   10     1 S    Thu Oct 22 19:51:11 2026     /Users/u/.local/bin/codex app-server',
  '   11    10 S    Thu Oct  2 09:05:00 2026     /bin/sleep 120',
  '   12    10 R+   Thu Oct 22 19:51:12 2026     dd a=1',
  '   14    10 Z    Thu Oct 22 19:51:14 2026     (true)',
  '   15    10 S    Thu Oct 22 19:52:00 2026     node old.js',
  '   16    10 S    Thu Oct 22 19:51:16 2026     node w.js',
  '   17    10 S    Thu Oct 22 19:51:17 2026     node w2.js',
  '   18    10 S    Thu Oct 22 19:51:18 2026     /bin/sh -c while :; do :; done',
  '   20    10 S    Thu Oct 22 19:51:20 2026     /bin/dd if=/dev/zero',
  '   21    10 S    Thu Oct 22 19:51:21 2026     node b.js',
  '   23    10 S    Thu Oct 22 19:51:23 2026     node born.js',
  '   24    10 R+   Thu Oct 22 19:51:24 2026     ps -axww -o pid=,ppid=,stat=,lstart=,command=',
  '   25    10 S    Thu Oct 22 19:52:25 2026     node worker.js',
  '   26    10 S    Thu Oct 22 19:51:26 2026     node note.js',
].join('\n')

test('1g2: psProcs over the three captured-shape listings: the pids, sessions, states, starts and argv0 each row case names, a garbled row 19 throwing naming 19 alone, codexBackground running and unknown over the unsteady rows, and running with pids [26] and no unknown over row 26', () => {
  const pp = Object.fromEntries(psProcs(PS_PLAIN, PS_ENV, PS_AFTER).map((p) => [p.pid, p]))
  let psThrew = null
  try { psProcs(PS_PLAIN + '\n   19    10 S    garbled HOME=/secret', PS_ENV, PS_AFTER) } catch (e) { psThrew = e.message }
  const ppBg = codexBackground({ procs: Object.values(pp).filter((p) => [10, 16, 17, 18, 20, 21, 23, 25].includes(p.pid)) }, { pid: 10, start: pp[10].start }, { inherited: 'outer', session: 'work' })
  const ppBg26 = codexBackground({ procs: Object.values(pp).filter((p) => [10, 26].includes(p.pid)) }, { pid: 10, start: pp[10].start }, { inherited: null, session: '01a0e956-923c' })
  assert.equal(JSON.stringify(Object.keys(pp)), JSON.stringify(['10', '11', '12', '14', '15', '16', '17', '18', '20', '21', '23', '25', '26']))
  assert.equal(pp[10].session, '01a0e956-923c')
  assert.equal(pp[10].argv0, '/Users/u/.local/bin/codex')
  assert.equal(pp[10].ppid, 1)
  assert.equal(pp[10].start, new Date(2026, 9, 22, 19, 51, 11).getTime() / 1000)
  assert.equal(pp[11].session, null)
  assert.ok(pp[11].start < pp[10].start)
  assert.equal(pp[12].session, '')
  assert.equal(pp[12].state, 'R')
  assert.equal(pp[14].state, 'Z')
  assert.equal(pp[14].session, null)
  assert.equal(pp[15].session, null)
  assert.equal(pp[15].start, new Date(2026, 9, 22, 19, 52, 0).getTime() / 1000)
  assert.equal(pp[16].session, null)
  assert.equal(pp[16].argv0, 'node')
  assert.equal(pp[17].session, null)
  assert.equal(pp[18].session, null)
  assert.equal(pp[20].session, null)
  assert.equal(pp[21].session, null)
  assert.equal(pp[21].argv0, 'node')
  assert.equal(pp[23].session, null)
  assert.equal(pp[25].session, null)
  assert.equal(pp[25].ppid, 10)
  assert.equal(pp[25].state, 'S')
  assert.equal(pp[25].argv0, 'node')
  assert.equal(psThrew, 'a ps row could not be read: 19')
  assert.equal(ppBg.running, true)
  assert.notEqual(ppBg.unknown, null)
  assert.equal(pp[26].session, 'work')
  assert.equal(ppBg26.running, true)
  assert.equal(ppBg26.unknown, null)
  assert.equal(JSON.stringify(ppBg26.pids), JSON.stringify([26]))
})

const row = (t, pid) => t.split('\n').find((l) => new RegExp(`^ +${pid} `).test(l))
const extendsRow = (pid) => row(PS_ENV, pid).startsWith(row(PS_PLAIN, pid) + ' ')
test('3g2: without psProcs, rows 10 to 26 of the three listings carry the cases 1g2\'s comment names: extended by -E, equal across reads, missing, restarted, exec\'d, the name twice, born, after-only, reused, and the name inside NOTE', () => {
  for (const p of [10, 12, 17, 21, 22]) assert.ok(extendsRow(p), `row ${p}`)
  for (const p of [10, 12, 17]) assert.equal(row(PS_AFTER, p), row(PS_PLAIN, p))
  for (const p of [11, 14]) { assert.equal(row(PS_ENV, p), row(PS_PLAIN, p)); assert.equal(row(PS_AFTER, p), row(PS_PLAIN, p)) }
  assert.match(row(PS_PLAIN, 12), /dd a=1$/)
  assert.ok(!row(PS_ENV, 13))
  assert.ok(!row(PS_AFTER, 13))
  assert.ok(row(PS_ENV, 22))
  assert.ok(!row(PS_AFTER, 22))
  assert.ok(row(PS_PLAIN, 15).includes('19:51:15'))
  assert.ok(row(PS_ENV, 15).includes('19:52:00'))
  assert.ok(row(PS_AFTER, 15).includes('19:52:00'))
  assert.ok(!row(PS_ENV, 16).includes('sh -c'))
  assert.ok(row(PS_AFTER, 16).endsWith('node w.js'))
  assert.equal(row(PS_ENV, 17).split('CODEX_SESSION_ID=').length, 3)
  for (const [p, a] of [[18, ' -c '], [20, ' if=']]) { assert.equal(row(PS_AFTER, p), row(PS_ENV, p)); assert.ok(row(PS_ENV, p).startsWith(row(PS_PLAIN, p) + a), `row ${p}`) }
  assert.ok(row(PS_AFTER, 21).endsWith('node b.js'))
  assert.ok(!row(PS_PLAIN, 23))
  assert.ok(row(PS_ENV, 23))
  assert.ok(row(PS_AFTER, 23))
  assert.ok(!row(PS_PLAIN, 24))
  assert.ok(!row(PS_ENV, 24))
  assert.ok(row(PS_AFTER, 24))
  assert.match(row(PS_PLAIN, 25), /^ +25 +1 Z .*19:50:25/)
  assert.match(row(PS_ENV, 25), /^ +25 +10 S .*19:52:25/)
  assert.match(row(PS_AFTER, 25), /^ +25 +10 S .*19:52:25/)
  assert.ok(extendsRow(26))
  assert.equal(row(PS_AFTER, 26), row(PS_PLAIN, 26))
  assert.equal(row(PS_ENV, 26).split('CODEX_SESSION_ID=').length, 2)
  assert.match(row(PS_ENV, 26), / NOTE=example CODEX_SESSION_ID=work /)
})

// With no /proc on macOS, a ps that fails makes the listing an error; run in a child whose PATH holds only a failing ps.
let failBin
const failPs = () => {
  if (failBin) return failBin
  failBin = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-ps-fail-'))
  fs.writeFileSync(path.join(failBin, 'ps'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  return failBin
}
test('1g3: with no /proc and a PATH holding only a ps that exits 1, processListing is an error starting ps could not be read with no procs, and codexBackground over it is unknown naming that error', { skip: hasProc && 'linux: processListing never reaches ps on a host with /proc' }, () => {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { processListing } from ${JSON.stringify(pathToFileURL(path.join(here, 'dctr-state.mjs')).href)}; process.stdout.write(JSON.stringify(processListing()))`], { env: { ...callerEnv, PATH: failPs() }, encoding: 'utf8', ...LIMIT })
  if (r.error) throw r.error
  if (r.signal) throw new Error(`the listing child was killed by ${r.signal}`)
  const got = JSON.parse(r.stdout)
  assert.match(got.error || '', /^ps could not be read/, `${r.stdout} ${r.stderr}`)
  assert.ok(!got.procs)
  assert.equal(codexBackground(got, { pid: 1, start: null }).unknown, got.error)
})

test('3g3: without the listing, the stub ps exits 1', { skip: hasProc && 'linux: 1g3 does not run' }, () => {
  const r = spawnSync(path.join(failPs(), 'ps'), [], { env: callerEnv, ...LIMIT })
  if (r.error) throw r.error
  if (r.signal) throw new Error(`the stub ps was killed by ${r.signal}`)
  assert.equal(r.status, 1)
})

// ---------------------------------------------------------------- clause 2: known-good inputs stay quiet

test('2a: quiet, an ordinary Codex turn with no warned line: the Stop exits 0 printing nothing, UserPromptSubmit prints nothing, no paused line', () => {
  const q = project('quiet')
  const qT = rollout(q, 'm1', F.TUI_TURN)
  const s = hook('dctr-cycle.mjs', q, as(F.STOP_MAIN, q, 'm1', qT, { last_assistant_message: 'alpha' }))
  const u = hook('dctr-cycle.mjs', q, as(F.UPS_MAIN, q, 'm1', qT), { DCTR_WATCH_SCRIPT: stub, STUB_LOG: path.join(q.dir, 'w.log') })
  assert.equal(s.code, 0, s.err)
  assert.equal(s.out, '')
  assert.equal(u.out, '')
  assert.equal(recLines(q, /paused/).length, 0)
})

// N1: a Codex process started from a Claude Code shell inherits CLAUDE_CODE_SESSION_ID and the Claude session's pane.
// The old clause's four runs, in its order, in one project with one environment, and every conjunct read after all four.
// u2's latch is null where its file does not exist; any other read error or bad JSON throws.
const latchOf = (id) => { let text; try { text = fs.readFileSync(path.join(stateDir(id), 'gauge.json'), 'utf8') } catch (e) { if (e.code === 'ENOENT') return null; throw e } return JSON.parse(text) }
test('1f: under-claude, CLAUDE_CODE_SESSION_ID set: a PermissionRequest and a ready-line Stop for u1, a PostToolUse for u2 and a SessionStart clear for u3, in that order on u1\'s rollout, each exit 0 printing nothing on stdout; after all four the record unchanged, no typer log, no herdr call, no gauge latch for u2', () => {
  const up99 = F.TUI_NEXT.map((l) => l.replace('"last_token_usage":{"input_tokens":17501', '"last_token_usage":{"input_tokens":99000').replace('2026-09-28T18:53:17.141Z', '2026-09-28T18:53:59.000Z'))
  const uc = project('under-claude', { on: '- auto-cycle: on cap 10 tier 90000', lines: ['- auto-cycle: warned u1 10000'] })
  warnedLatch('u1')
  shim(uc, { session: 'u1' })
  const ucEnv = { CLAUDE_CODE_SESSION_ID: 'c1a0de00-0000-4000-8000-00000000000c', DCTR_TYPER_SCRIPT: stub, STUB_LOG: path.join(uc.dir, 'typer.log') }
  const ucT = rollout(uc, 'u1', [F.TUI_TURN, up99])
  const before = fs.readFileSync(uc.record, 'utf8')
  const runs = [
    hook('dctr-cycle.mjs', uc, as(F.PERMISSION, uc, 'u1', ucT), ucEnv),
    hook('dctr-cycle.mjs', uc, as(F.STOP_MAIN, uc, 'u1', ucT, { last_assistant_message: READY }), ucEnv),
    hook('dctr-gauge.mjs', uc, as(F.POST_MAIN, uc, 'u2', ucT), ucEnv),
    hook('dctr-restore.mjs', uc, as(F.SS_CLEAR, uc, 'u3', ucT), ucEnv),
  ]
  for (const r of runs) { assert.equal(r.code, 0, r.err); assert.equal(r.out, '') }
  assert.equal(fs.readFileSync(uc.record, 'utf8'), before)
  assert.ok(!fs.existsSync(path.join(uc.dir, 'typer.log')))
  assert.equal(calls(uc).length, 0, JSON.stringify(calls(uc)))
  assert.equal(latchOf('u2'), null)
})

// ---------------------------------------------------------------- clause 3: the staged inputs carry it, no hook run

const J = (l) => JSON.parse(l)
test('3a: without the hooks, SessionStart sources clear, compact and startup; no agent_id in POST_MAIN and one in POST_SEAT; PermissionRequest naming the e10probe-outside command; SS_CLEAR, POST_MAIN, PERMISSION and STOP_BG with rollout- transcripts', () => {
  assert.equal(F.SS_CLEAR.source, 'clear')
  assert.equal(F.SS_COMPACT.source, 'compact')
  assert.equal(F.SS_STARTUP.source, 'startup')
  assert.ok(!('agent_id' in F.POST_MAIN))
  assert.ok('agent_id' in F.POST_SEAT)
  assert.equal(F.PERMISSION.hook_event_name, 'PermissionRequest')
  assert.match(F.PERMISSION.tool_input.command, /e10probe-outside/)
  for (const p of [F.SS_CLEAR, F.POST_MAIN, F.PERMISSION, F.STOP_BG]) assert.match(p.transcript_path, /\/rollout-[^/]+\.jsonl$/)
})

test('3b: without the hooks, BG_RUNNING ends in a task_complete, BG_DONE\'s completion comes after it, and STOP_BG lists no background_tasks', () => {
  assert.equal(F.BG_RUNNING.map(J).at(-1).payload.type, 'task_complete')
  assert.ok(J(F.BG_DONE[0]).timestamp > F.BG_RUNNING.map(J).at(-1).timestamp)
  assert.ok(!('background_tasks' in F.STOP_BG))
})

const lastPrompt = (t) => t.split('\n').findLast((l) => l.startsWith('›'))
test('3c (typer half): without the hooks, PANE_0160_BEFORE and _CLEARED end in the empty composer\'s placeholder, _DRAFT in the draft; 1e15\'s staged gated marker names OLD and 1e\'s is null', () => {
  need('1e', '1e15')
  assert.equal(lastPrompt(F.PANE_0160_BEFORE), '› Ask Codex to do anything')
  assert.equal(lastPrompt(F.PANE_0160_CLEARED), '› Ask Codex to do anything')
  assert.equal(lastPrompt(F.PANE_0160_DRAFT), '› draft text typed after clear, not')
  assert.equal(tStale.stagedGated?.session_id, OLD)
  assert.equal(tNormal.stagedGated, null)
})

test('3i: without the typer, PANE_0160_BLANK is a string with no › line, and PANE_0160_CLEARED ends in the empty composer\'s placeholder', () => {
  assert.equal(typeof F.PANE_0160_BLANK, 'string')
  assert.equal(lastPrompt(F.PANE_0160_BLANK), undefined)
  assert.equal(lastPrompt(F.PANE_0160_CLEARED), '› Ask Codex to do anything')
})

// Poll i (from 1) reads RESET_SEQ[i - 1] at TT.poll * (i - 1) ms; the pane is focused through poll RESET.focus.
test('3j: without the typer or the shim, 1e21\'s staged reads: 12 blank, the composer, 15 blank; all blank reads exceed the session bound in polls and the 15 after the composer do not; focus leaves inside the second blank run, past the bound from the first blank read and inside it from the restart', () => {
  const TTv = JSON.parse(TT), boundPolls = TTv.session / TTv.poll, blank = (t) => lastPrompt(t) === undefined
  const firstUnfocused = RESET.focus + 1, restartPoll = RESET.before + 2
  assert.equal(RESET_SEQ.length, RESET.before + 1 + RESET.after)
  assert.ok(RESET_SEQ.slice(0, RESET.before).every(blank))
  assert.equal(lastPrompt(RESET_SEQ[RESET.before]), '› Ask Codex to do anything')
  assert.ok(RESET_SEQ.slice(RESET.before + 1).every(blank))
  assert.equal(lastPrompt(F.PANE_0160_BEFORE), '› Ask Codex to do anything')
  assert.ok(RESET.before + RESET.after > boundPolls)
  assert.ok(RESET.after <= boundPolls)
  assert.ok(firstUnfocused > RESET.before + 1)
  assert.ok(firstUnfocused <= RESET_SEQ.length)
  assert.ok((firstUnfocused - 1) * TTv.poll >= TTv.session)
  assert.ok((RESET_SEQ.length - restartPoll) * TTv.poll < TTv.session)
})

test('3h: without the hooks, BLOCK_CONTINUATION is a user message opening <hook_prompt and an assistant answer with no ready line, in one turn', () => {
  const bc = F.BLOCK_CONTINUATION.map(J)
  assert.equal(bc.length, 2)
  assert.equal(bc[0].payload.role, 'user')
  assert.match(bc[0].payload.content[0].text, /^<hook_prompt /)
  assert.equal(bc[1].payload.role, 'assistant')
  assert.ok(!/auto-cycle: ready\s*$/.test(bc[1].payload.content[0].text))
  assert.equal(bc[0].payload.internal_chat_message_metadata_passthrough.turn_id, bc[1].payload.internal_chat_message_metadata_passthrough.turn_id)
})

test('3f: without the hooks, B5 run 1 reports cell 6 running once and CELL_DONE never ends it, its turn ends in a task_complete, CELL_DONE opens with a CommandExecution; b5Lines differ from the capture in its last message alone, READY; the suite runs as argv0 codex, and a work process carries CODEX_SESSION_ID=work', async () => {
  const b5Out = F.CELL_RUNNING.filter((l) => /Script running with cell ID 6/.test(l))
  const envWork = work()
  await sleep(200)
  const workEnv = (() => { try { return hasProc ? fs.readFileSync(`/proc/${envWork.pid}/environ`, 'utf8') : execFileSync('ps', ['-wwE', '-o', 'command=', '-p', String(envWork.pid)], { encoding: 'utf8', env: callerEnv, ...LIMIT }).trim().split(' ').join('\0') } catch { return '' } })()
  await envWork.end()
  assert.equal(b5Out.length, 1)
  assert.ok(F.CELL_DONE.every((l) => !/cell ID 6|Script completed/.test(l)))
  assert.equal(J(F.CELL_RUNNING.at(-1)).payload.type, 'task_complete')
  assert.equal(J(F.CELL_DONE[0]).payload.item.type, 'CommandExecution')
  assert.equal(b5Lines.filter((l, i) => l !== F.CELL_RUNNING[i]).length, 1)
  assert.equal(J(b5Lines.at(-1)).payload.last_agent_message, READY)
  assert.equal(path.basename(process.argv0), 'codex')
  assert.ok(workEnv.split('\0').includes('CODEX_SESSION_ID=work'), 'no CODEX_SESSION_ID=work entry in the work process environment')
})

test('3e: without the hooks, the captured red-team marker is a gate with no pane, detached, labelled red-team, naming a red-team.out transcript', () => {
  assert.equal(F.REDTEAM_MARKER.role, 'gate')
  assert.equal(F.REDTEAM_MARKER.paneId, '')
  assert.equal(F.REDTEAM_MARKER.detached, true)
  assert.equal(F.REDTEAM_MARKER.label, 'red-team')
  assert.match(F.REDTEAM_MARKER.file, /red-team\.out$/)
})

test('3k: without the hooks, the module-scope inputs: stallFrom falls inside STALLED_TURN past PRIOR_TURN_0160; GONE_WT\'s longest watch is 8 s; B5_TURN is CELL_RUNNING\'s task_complete turn; API_ERROR\'s completion names API_ERROR_TURN and STALLED_TURN\'s task_started STALLED_TURN_ID; DRAFT_BEFORE and RETRY_DRAFT end on a draft, RETRY_DRAFT after the resume line and INTERRUPTED_LINE', () => {
  const prior = Buffer.byteLength(jl(F.PRIOR_TURN_0160))
  assert.ok(stallFrom > prior, `${stallFrom} ${prior}`)
  assert.ok(stallFrom < Buffer.byteLength(jl(F.PRIOR_TURN_0160, F.STALLED_TURN)))
  assert.equal(JSON.parse(GONE_WT).max, 8000)
  assert.equal(J(F.CELL_RUNNING.at(-1)).payload.type, 'task_complete')
  assert.equal(J(F.CELL_RUNNING.at(-1)).payload.turn_id, B5_TURN)
  assert.equal(J(F.API_ERROR.at(-1)).payload.turn_id, API_ERROR_TURN)
  assert.equal(F.STALLED_TURN.map(J).find((e) => e.payload?.type === 'task_started')?.payload.turn_id, STALLED_TURN_ID)
  assert.notEqual(STALLED_TURN_ID, API_ERROR_TURN)
  assert.equal(lastPrompt(DRAFT_BEFORE), '› my own draft')
  assert.equal(lastPrompt(RETRY_DRAFT), '› my own draft')
  assert.ok(RETRY_DRAFT.includes(`› ${CODEX_RESUME_LINE}\n`))
  assert.ok(RETRY_DRAFT.indexOf(F.INTERRUPTED_LINE) > RETRY_DRAFT.indexOf(CODEX_RESUME_LINE))
})
