// node:test suite driving hooks/dctr-typer.mjs, the auto-cycle typer, as dctr-cycle.mjs launches it: `node
// hooks/dctr-typer.mjs <one JSON argument>`, apart from the bad-launch cases, whose one argument is one the Stop hook never
// passes (a field missing or mistyped, or text that is not JSON); one process per case in its own project, session and
// pane, with a `herdr` PATH shim that logs every call and plays a scripted pane: its session, status and focus, what /clear does (a restore
// file written, none, or a stale one) and whether the new session replies to the resume line (never into a new
// transcript whose folder does not exist). The shim never reaches a
// herdr server. Every typer case runs at the fixture timings T, a 20 ms poll, except the long claim case, which runs at
// CLAIM_TIMES, and the times-not-json case, whose DCTR_TYPER_TIMES does not parse, so it runs at TYPER_TIMES. Then the
// prompt gate, hooks/dctr-promptgate.mjs, spawned as hooks.json registers it (the payload on stdin, TMPDIR in its
// environment, and HERDR_PANE_ID where the case gives it a pane), on both hosts' captured UserPromptSubmit payloads,
// and its registration read from hooks/hooks.json and the Codex install. Then the typer launched as on Codex (host codex), copied from the typer cases
// of dctr-codex.hooks.selftest.mjs: each case a git repo of its own, the old session's rollout the real capture
// TUI_TURN, the timings CT (T's values), and a second shim playing a codex-cli 0.160.0 pane from the PANE_0160_*
// captures, which runs the real prompt gate on every line the typer sends but the /clear. Titles starting "Codex," are
// those cases.
//
// Each shim answers every `pane get` past the READ_BOUND-th, and the Codex shim every `pane read` from then on, as a
// failed read does: exit 1 with an error on stderr. Each shim also writes the stop file in the session's repo at that
// read, since the wait on another claim reads no pane reading. The typer reads the stop file at the start of each
// poll, so one still polling after the bound read stops on the poll after it. A typer still running when its child
// timeout fires, whatever it is doing then, throws there before any assertion. READ_BOUND sits well above the most
// pane gets any case makes.
//
// A case is built (its fixture written) once and run (the typer spawned) once, the first time a test asks for either;
// later tests read that build or run, and a build or run that threw throws the same error to every test that asks. The
// tests titled "fixture:" assert nothing the typer or the gate printed or wrote. Those for clauses 3a, 3a2, 3a4, 3c,
// 3c2, 3c4 and 3c5, the key-line test and the Codex clause 3c test read built fixtures and run no typer. Those for
// clauses 3a5, 3a6, 3b, 3c3, 3d, 3d2 and 3x, and the herdr-old test, read what a shim did or wrote during a run. The bad-launch fixture test,
// those for clauses 3w4, 3w5, 3w6 and 3e, and the Codex clause 3i and 3j tests read module constants and files this
// file writes as it loads, and run nothing. Each typer child runs under a 60 s spawnSync timeout, the long claim case
// under 300 s and the times-not-json case under 200 s; each gate child runs under 20 s, the gate the Codex shim spawns
// under 10 s, and each git call under 30 s.
//
// The typer and the prompt gate exit 0 on every path they own, so a typer or gate child, the gate the Codex shim runs
// included, that exits any other way (another status, a signal, a timeout, a failed spawn) throws before any assertion
// of its test. So does a typer run in which a herdr shim failed on its own: a shim that cannot read its state or write
// its log records the error beside its state, and a failed herdr call the typer logged that the shim did not fail on
// purpose throws too. A git call that fails throws. A file a test reads throws when it is missing, except the gated
// marker, whose absence a test asserts as its outcome, the record of the record-removed case, and the typer's hook.log,
// which a typer that logged nothing never wrote and which then holds no failed call. A JSON file this file parses
// itself is parsed whole and throws when its text does not parse; a claim read through paneClaimHeld, the typer's own
// reader, counts one that does not parse as held. A shim log, a rollout and a transcript a test reads as entries
// throw when a line of the part they parse, trimmed at both ends, is not empty and does not parse; a transcript read
// past the Stop's length parses only what follows it. Records are read as text, and the transcripts clause 3c4 holds
// damaged or half-written on purpose are read as text.
// Every typer and gate child runs in an environment this file builds, never the caller's: PATH (a herdr shim this file
// writes first, then this node, then the caller's PATH), HOME and XDG_CONFIG_HOME under the temp directory, TMPDIR, and
// each child's own variables. Each git call gets the caller's PATH alone (git calls no herdr), the same HOME and
// XDG_CONFIG_HOME, no TMPDIR, an author and committer, no global or system config, no hooks and no excludes file.
// Files go under a temp directory this file makes, sets as TMPDIR and removes. Every module-scope table, emptied, trips a test. A title names each case
// by what its fixture holds and the outcome the test asserts for it, nothing beyond those inputs.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync, execFileSync } from 'node:child_process'
import { TYPER_TIMES } from './dctr-typerstep.mjs'
import { RESUME_LINE, R17_WHY, pauseToastArgs, autocycleTokenArgs, pausedToken, claimKey } from './dctr-pauses.mjs'
import { PREFIX } from './dctr-naming.mjs'
import { restoreFile, claimFile, reserveMarker, autoCycleDir, paneClaimHeld, gatedFile } from './dctr-state.mjs'
import { parseRecord } from './dctr-record.mjs'
import { RESUME_MARK } from './dctr-promptgate.mjs'
import { CODEX_HOOKS } from './dctr-codexinstall.mjs'
import * as F from './dctr-codex.fixtures.mjs'
import { CODEX_RESUME_LINE } from './dctr-codexhost.mjs'

// Absolute even under a relative TMPDIR, since the typer and this file must name one claim file by one path.
const tmp = fs.mkdtempSync(path.join(path.resolve(os.tmpdir()), 'dctr-typer-int-'))
process.env.TMPDIR = tmp
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }))
const home = path.join(tmp, 'home'), xdg = path.join(home, '.config'); fs.mkdirSync(xdg, { recursive: true })
// A child's environment, built here and never inherited: only PATH comes from the caller, behind the shim and this node.
const baseEnv = (shimBin) => ({ PATH: `${shimBin}:${path.dirname(process.execPath)}:${process.env.PATH}`, HOME: home, XDG_CONFIG_HOME: xdg, TMPDIR: tmp })

// A table's rows, failing when the table is emptied.
const rows = (t) => { assert.ok(t.length > 0, 'the table is empty'); return t }
// A value made the first time a test asks for it and read by every later test; an error it threw is thrown again.
const once = (fn) => {
  let state = null
  return () => {
    if (!state) { try { state = { v: fn() } } catch (e) { state = { e } } }
    if ('e' in state) throw state.e
    return state.v
  }
}

const T = { poll: 20, idle: 150, restore: 400, session: 400, firstTurn: 300 }
// What /clear itself writes into the new session's transcript (read from real host transcripts, Claude Code 2.1.27x to
// 2.1.280): a meta user caveat, a user entry carrying the /clear command, a system local_command entry.
const CLEAR_ENTRIES = [
  { type: 'user', isMeta: true, message: { role: 'user', content: '<local-command-caveat>Caveat: The messages below were generated by the user while running local commands.</local-command-caveat>' } },
  { type: 'user', message: { role: 'user', content: '<command-name>/clear</command-name>\n            <command-message>clear</command-message>\n            <command-args></command-args>' } },
  { type: 'system', subtype: 'local_command', content: '<local-command-stdout></local-command-stdout>' },
]
// A user entry cut off mid-write: it does not parse until '}}' completes it.
const PART = '{"type":"user","message":{"content":"stop, I am taking over"'
// Claude Code 2.1.288 UserPromptSubmit payloads, verbatim from doctrine-skills-project/.doctrine/records/e10-clear/
// probe-ups/hooklog.jsonl: line 27, a prompt typed in session 6b0cfa50; line 42, the resume line as the first prompt in
// d60053b3, the session SessionStart(clear) started at the /clear that ended 6b0cfa50.
const CC_UPS_PLAIN = {"session_id":"6b0cfa50-71fd-4829-a1de-6bc495ab318a","transcript_path":"/tmp/claude-1000/e10c-ups/claude-cfg/projects/-tmp-claude-1000-e10c-ups-proj/6b0cfa50-71fd-4829-a1de-6bc495ab318a.jsonl","cwd":"/tmp/claude-1000/e10c-ups/proj","scratchpad_dir":"/tmp/claude-1000/e10c-ups/cases/cc/tmp/claude-1000/-tmp-claude-1000-e10c-ups-proj/6b0cfa50-71fd-4829-a1de-6bc495ab318a/scratchpad","prompt_id":"d76f75ca-b16b-41ec-8b98-7760975aa5d9","permission_mode":"default","hook_event_name":"UserPromptSubmit","prompt":"Reply with the single word ok. probe-cc-a0"}
const CC_UPS_RESUME = {"session_id":"d60053b3-a67b-42da-8146-6b0f96a2ba3b","transcript_path":"/tmp/claude-1000/e10c-ups/claude-cfg/projects/-tmp-claude-1000-e10c-ups-proj/d60053b3-a67b-42da-8146-6b0f96a2ba3b.jsonl","cwd":"/tmp/claude-1000/e10c-ups/proj","scratchpad_dir":"/tmp/claude-1000/e10c-ups/cases/cc/tmp/claude-1000/-tmp-claude-1000-e10c-ups-proj/d60053b3-a67b-42da-8146-6b0f96a2ba3b/scratchpad","prompt_id":"d248ac44-18dd-4670-b6ef-a0033b28356d","permission_mode":"default","hook_event_name":"UserPromptSubmit","prompt":"/doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)"}
// Each host's pair: the session before the /clear (the plain prompt's), the session the /clear started (the resume's).
const HOSTS = [['claude', CC_UPS_PLAIN, CC_UPS_RESUME], ['codex', F.UPS_PLAIN_0160, F.UPS_RESUME_0160]]

// ---------------------------------------------------------------- the typer end to end

const typer = path.join(import.meta.dirname, 'dctr-typer.mjs')
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
fs.writeFileSync(path.join(bin, 'herdr'), `#!/usr/bin/env node
const fs = require('fs')
const args = process.argv.slice(2)
// A failure of the shim's own (its state or log unreadable, a write that failed) is recorded beside its state for the
// test to throw on; a failed call the script asks for counts in st.failed.
try {
const st = JSON.parse(fs.readFileSync(process.env.SHIM_STATE, 'utf8'))
const save = () => fs.writeFileSync(process.env.SHIM_STATE, JSON.stringify(st))
const logged = { args }
if (args[0] === 'pane' && args[1] === 'get') {
  st.gets = (st.gets || 0) + 1
  // Past the bound: a failed read, and the stop file, which ends the wait on another claim too.
  if (st.gets > st.bound) {
    st.failed = (st.failed || 0) + 1; save(); fs.mkdirSync(require('path').dirname(st.stopFile), { recursive: true }); fs.writeFileSync(st.stopFile, '')
    fs.appendFileSync(process.env.SHIM_LOG, JSON.stringify({ args }) + '\\n'); process.stderr.write('{"error":{"code":"server_error","message":"bound"}}\\n'); process.exit(1)
  }
  if (st.appendAt && st.gets === st.appendAt.n) fs.appendFileSync(st.appendAt.file, st.appendAt.line + '\\n')
  if (st.removeAt && st.gets === st.removeAt.n) { fs.rmSync(st.removeAt.file, { force: true }); logged.removed = true }
  // replyAfterGets: the reply to the resume line lands on the Nth read after it, not as it is typed.
  if (st.pending && st.gets === st.pending.at) { fs.appendFileSync(st.newTranscript, st.pending.text); delete st.pending; logged.replied = true }
  const failing = st.fail || (st.failAfterClear && st.clearedAt)
  if (failing) st.failed = (st.failed || 0) + 1
  save()
  if (failing) { fs.appendFileSync(process.env.SHIM_LOG, JSON.stringify(logged) + '\\n'); process.stderr.write('{"error":{"code":"server_error","message":"boom"}}\\n'); process.exit(1) }
  if (st.clearedAt) st.getsSinceClear = (st.getsSinceClear || 0) + 1
  save()
  if (st.onClear === 'late' && st.getsSinceClear === st.restoreAfterGets) fs.writeFileSync(st.restoreFile, JSON.stringify({ session_id: st.newSession, transcript_path: st.newTranscript }))
  const session = st.clearedAt && st.getsSinceClear > (st.newSessionAfterGets || 0) ? st.newSession : st.session
  const status = st.clearedAt && st.statusAfterClear && st.getsSinceClear <= st.statusAfterClear.length ? st.statusAfterClear[st.getsSinceClear - 1] : (st.status || 'idle')
  const focused = st.gets <= (st.focusedGets || 0)
  logged.session = session; logged.focused = focused; logged.status = status
  fs.appendFileSync(process.env.SHIM_LOG, JSON.stringify(logged) + '\\n')
  console.log(JSON.stringify({ result: { pane: { pane_id: args[2], agent_status: status, focused, ...(st.noSession ? {} : { agent_session: { value: session } }) } } }))
  process.exit(0)
}
fs.appendFileSync(process.env.SHIM_LOG, JSON.stringify(logged) + '\\n')
if (args[0] === 'pane' && args[1] === 'run') {
  if (st.runFails) { st.failed = (st.failed || 0) + 1; save(); process.stderr.write('{"error":{"code":"server_error"}}\\n'); process.exit(1) }
  if (args[3] === '/clear') {
    st.clearedAt = Date.now(); save()
    if (st.onClear === 'write' || st.onClear === 'stale') fs.writeFileSync(st.restoreFile, JSON.stringify({ session_id: st.onClear === 'stale' ? st.session : st.newSession, transcript_path: st.newTranscript }))
    if (st.appendOnClear) fs.appendFileSync(st.appendOnClear.file, st.appendOnClear.line + '\\n')
  } else if (st.reply && fs.existsSync(require('path').dirname(st.newTranscript))) {
    // A new transcript whose folder does not exist gets no reply, a scripted path: the send is logged above either way.
    // What Claude Code writes when a slash command with arguments is typed (read from host transcripts): the command
    // entry, the skill's loaded text as a meta entry, then the reply.
    const [name, ...rest] = String(args[3]).split(' ')
    const cmd = name.startsWith('/') ? [{ type: 'user', message: { role: 'user', content: '<command-message>' + name.slice(1) + '</command-message>\\n<command-name>' + name + '</command-name>\\n<command-args>' + rest.join(' ') + '</command-args>' } },
      { type: 'user', isMeta: true, message: { role: 'user', content: [{ type: 'text', text: 'Base directory for this skill: /x' }] } }] : [{ type: 'user', message: { content: args[3] } }]
    const text = [...cmd, { type: 'assistant', message: { content: 'ok' } }].map((e) => JSON.stringify(e)).join('\\n') + '\\n'
    if (st.replyAfterGets) { st.pending = { at: (st.gets || 0) + st.replyAfterGets, text }; save() } else fs.appendFileSync(st.newTranscript, text)
  }
}
} catch (e) { fs.appendFileSync(process.env.SHIM_STATE + '.err', String((e && e.stack) || e) + '\\n'); process.exit(3) }
process.exit(0)
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const jl = (...es) => es.map((e) => JSON.stringify(e) + '\n').join('')
const env = baseEnv(bin)

// Pane gets each shim answers before it answers as a failed read: well above the most any case makes. A typer that has
// not reached it when its child timeout fires throws there.
const READ_BOUND = 100
const CHILD_MS = 60000

/** Throws unless a spawnSync child exited by itself with status 0, as the typer and the gate do on every path they
 *  own: another status, a signal, a timeout or a failed spawn is no answer from it. */
function exitedZero(r, what) {
  if (r.error) throw r.error
  if (r.status !== 0) throw new Error(`${what} did not exit 0: signal ${r.signal}, status ${r.status}, stderr ${String(r.stderr).slice(0, 2000)}`)
}
/** A JSON file's value, or null when it does not exist; one that cannot be read or does not parse throws. */
function jsonOrAbsent(file) {
  let text
  try { text = fs.readFileSync(file, 'utf8') } catch (e) { if (e.code === 'ENOENT') return null; throw e }
  return JSON.parse(text)
}
/** A shim log's calls, one JSON line each; the log is created empty when the case is built, so a missing one throws. */
const shimCalls = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
// The typer's hook.log lines for a herdr call that failed or answered with no pane.
const HERDR_FAILED = / auto-cycle typer: (herdr pane (get|run|read) failed|herdr pane get carried no pane|autocycle token not published|auto-cycle toast not raised)/
/** The shim's state after a typer run, throwing when the shim failed on its own: its error file, a gate run it could not
 *  judge, or a failed herdr call in the typer's hook.log (under `tmpdir`, for `session`) the shim did not fail on purpose. */
function shimAfter(f, tmpdir, session) {
  const err = `${f.shimState}.err`
  if (fs.existsSync(err)) throw new Error(`the herdr shim failed on its own: ${fs.readFileSync(err, 'utf8')}`)
  const st = JSON.parse(fs.readFileSync(f.shimState, 'utf8'))
  if (st.gateError) throw new Error(`the shim's prompt gate run gave no verdict: ${st.gateError}`)
  let log = ''
  try { log = fs.readFileSync(path.join(tmpdir, `${PREFIX}-${session}`, 'hook.log'), 'utf8') } catch (e) { if (e.code !== 'ENOENT') throw e }
  const failed = log.split('\n').filter((l) => HERDR_FAILED.test(l)).length
  if (failed !== (st.failed || 0)) throw new Error(`the typer logged ${failed} failed herdr calls where the shim failed ${st.failed || 0} on purpose:\n${log}`)
  return st
}

/** One typer case's fixture in its own project, session and pane. `st` is the shim's script; `pre` edits the fixture
 *  after the rest is written. */
function buildTyper(name, st = {}, { pre, recordRepo = 'same', noStopAt = false, launch = (x) => JSON.stringify(x) } = {}) {
  assert.ok(Object.keys(T).length > 0, 'the timing table T is empty')
  const dir = path.join(tmp, name)
  const proj = path.join(dir, 'proj'); fs.mkdirSync(path.join(proj, '.git'), { recursive: true })
  const recRoot = recordRepo === 'same' ? proj : path.join(dir, 'track')
  if (recordRepo !== 'same') fs.mkdirSync(path.join(recRoot, '.git'), { recursive: true })
  const record = path.join(recRoot, '.doctrine/records/r.md')
  const session = `s-${name}`, pane = `w1:p-${name}`
  const recordText = `# record\n- State: Open\n- auto-cycle: on cap 10 tier 60%\n- auto-cycle: warned ${session} 60%\n- auto-cycle: ready\n`
  write(record, recordText)
  // The key line as the Stop computes it at launch (claimKey, as dctr-cycle.mjs does), on the record before `pre` edits it.
  const keyLine = claimKey(parseRecord(recordText).entries, session)
  const transcript = path.join(dir, 'old.jsonl')
  write(transcript, jl({ type: 'user', message: { content: 'go' } }, { type: 'assistant', message: { content: 'done\nauto-cycle: ready' } }))
  const length = fs.statSync(transcript).size
  const newTranscript = path.join(dir, 'new.jsonl'); write(newTranscript, '')
  const shimState = path.join(dir, 'shim.json'), shimLog = path.join(dir, 'shim.log')
  const stopAt = Date.parse('2026-09-24T07:04:08.432Z')
  const f = { dir, proj, recRoot, record, session, pane, transcript, length, newTranscript, shimState, shimLog, stopAt, keyLine, recordText }
  fs.writeFileSync(shimLog, '')
  fs.mkdirSync(autoCycleDir(), { recursive: true })
  fs.writeFileSync(shimState, JSON.stringify({ session, newSession: `${session}-new`, status: 'idle', restoreFile: restoreFile(pane), onClear: 'write', reply: true, newTranscript,
    bound: READ_BOUND, stopFile: path.join(proj, '.doctrine/auto-cycle.stop'), ...st }))
  pre?.(f)
  f.launch = launch({ pane, session, transcript, length, record, hash: 'abc123', project: proj, n: 3, phase: 'e8-fixture', keyLine, ...(noStopAt ? {} : { stopAt }) })
  return f
}

/** The typer run on a built fixture. The record is read whole after the run; only `recordMayGo` lets it be missing. */
function runTyper(f, { extraEnv = {}, timeout = CHILD_MS, recordMayGo = false } = {}) {
  const r = spawnSync(process.execPath, [typer, f.launch], { env: { ...env, DCTR_TYPER_TIMES: JSON.stringify(T), SHIM_STATE: f.shimState, SHIM_LOG: f.shimLog, ...extraEnv }, encoding: 'utf8', timeout })
  exitedZero(r, 'the typer')
  shimAfter(f, tmp, f.session)
  const calls = shimCalls(f.shimLog)
  const runs = calls.filter((c) => c.args[0] === 'pane' && c.args[1] === 'run')
  const recText = recordMayGo && !fs.existsSync(f.record) ? null : fs.readFileSync(f.record, 'utf8'), lines = (recText ?? '').split('\n')
  return {
    ...f, code: r.status, pid: r.pid, calls, runs,
    clears: runs.filter((c) => c.args[3] === '/clear').length, resumes: runs.filter((c) => c.args[3] === RESUME_LINE).length,
    paused: lines.filter((l) => l.startsWith('- auto-cycle paused: ')),
    cycled: lines.filter((l) => l.startsWith('- auto-cycle: cycle ')),
    alerts: calls.filter((c) => c.args[1] === 'report-metadata').length + calls.filter((c) => c.args[0] === 'notification').length,
    state: recText === null ? null : parseRecord(recText).state?.raw,
  }
}

/** A typer case: calling it runs the typer once on the fixture; `.built()` is the fixture alone, with no typer run. */
function typerCase(name, st = {}, opts = {}) {
  const built = once(() => buildTyper(name, st, opts))
  const run = once(() => runTyper(built(), opts))
  run.built = built
  return run
}
const sends = (c) => `${c.clears},${c.resumes}`
const detail = (c) => `code ${c.code} sends ${sends(c)} paused ${JSON.stringify(c.paused)} cycled ${JSON.stringify(c.cycled)} calls ${JSON.stringify(c.calls.map((x) => x.args.slice(0, 2).join(' ')))}`
const setShim = (f, more) => {
  const file = path.join(f.dir, 'shim.json')
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...more(f) }))
}
const clearJl = () => jl(...rows(CLEAR_ENTRIES))
// A sender's claim naming the typer's pane, its pid live (this suite's own), which the shim removes on read n.
const senderClaim = (f) => path.join(autoCycleDir(), `sender-${process.pid}.${f.pane.replace(/[^A-Za-z0-9_-]/g, '_')}.claim`)
const holdClaim = (n, body = (f) => JSON.stringify({ pid: process.pid, pane: f.pane })) => (f) => { write(senderClaim(f), body(f)); f.heldBefore = paneClaimHeld(f.pane); setShim(f, () => ({ removeAt: { n, file: senderClaim(f) } })) }
const removedAt = (c) => c.calls.findIndex((x) => x.removed)
const firstClear = (c) => c.calls.findIndex((x) => x.args[3] === '/clear')
// The long claim case: every timing a hundredth of its default but the poll, 400 ms, held for 25 polls.
const CLAIM_TIMES = Object.fromEntries(Object.entries(TYPER_TIMES).map(([k, v]) => [k, k === 'poll' ? 400 : v / 100]))
const CLAIM_POLLS = 25
const R16 = '["- auto-cycle paused: auto-cycle stopped: you typed in this pane"]'
const R17_READ = '["- auto-cycle paused: could not type into the pane: the transcript could not be read"]'
const R17_LOOKUP = '["- auto-cycle paused: could not type into the pane: herdr could not read the pane"]'
const R14 = '["- auto-cycle paused: cleared, but the new session did not start doctrine"]'
const CYCLE3 = '["- auto-cycle: cycle 3 tree abc123"]'

const normal = typerCase('normal')
const taken = typerCase('taken', {}, { pre: (f) => { reserveMarker(claimFile(f.session, f.keyLine)) } })
const stopped = typerCase('stopfile', {}, { pre: (f) => write(path.join(f.proj, '.doctrine/auto-cycle.stop'), '') })
const stoppedRec = typerCase('stopfile-rec', {}, { recordRepo: 'other', pre: (f) => write(path.join(f.recRoot, '.doctrine/auto-cycle.stop'), '') })
const stopLate = typerCase('stopfile-while-waiting', { focusedGets: 100000 }, { pre: (f) => {
  fs.mkdirSync(path.join(f.proj, '.doctrine'), { recursive: true })
  setShim(f, () => ({ appendAt: { n: 3, file: path.join(f.proj, '.doctrine/auto-cycle.stop'), line: '' } }))
} })
const stopOff = typerCase('stopfile-off', {}, { pre: (f) => { fs.appendFileSync(f.record, '- auto-cycle: off\n'); write(path.join(f.proj, '.doctrine/auto-cycle.stop'), '') } })
const stopExited = typerCase('stopfile-exited', {}, { pre: (f) => { fs.appendFileSync(f.record, '- State: Exited.\n'); write(path.join(f.proj, '.doctrine/auto-cycle.stop'), '') } })
const takeover = typerCase('takeover', {}, { pre: (f) => { write(f.newTranscript, clearJl()); setShim(f, () => ({ appendAt: { n: 2, file: f.newTranscript, line: `${JSON.stringify({ type: 'user', message: { content: 'what does foo.js do?' } })}\n${JSON.stringify({ type: 'assistant', message: { content: 'it does x' } })}` } })) } })
const clearOnly = typerCase('clear-entries-only', {}, { pre: (f) => write(f.newTranscript, clearJl()) })
const newGone = typerCase('new-transcript-unreadable', { newTranscript: path.join(tmp, 'no-such-dir', 'new.jsonl') })
const partNew = typerCase('partial-new', {}, { pre: (f) => { write(f.newTranscript, clearJl() + PART); setShim(f, () => ({ appendAt: { n: 4, file: f.newTranscript, line: '}}' } })) } })
const damagedNew = typerCase('damaged-new', {}, { pre: (f) => write(f.newTranscript, `${clearJl()}{"type":"user","mess\n${JSON.stringify({ type: 'assistant', message: { content: 'x' } })}\n`) })
const partOld = typerCase('partial-old', {}, { pre: (f) => fs.appendFileSync(f.transcript, PART) })
const pausedBefore = typerCase('paused-before-first-read', {}, { pre: (f) => fs.appendFileSync(f.record, '- auto-cycle paused: waiting for your permission approval\n') })
const claimed = typerCase('claim-held', {}, { pre: holdClaim(4) })
const torn = typerCase('claim-torn', {}, { pre: holdClaim(4, () => '{"pid": ') })
const longClaim = typerCase('claim-held-long', {}, { pre: holdClaim(CLAIM_POLLS + 1), extraEnv: { DCTR_TYPER_TIMES: JSON.stringify(CLAIM_TIMES) }, timeout: 300000 })
const changed = typerCase('changed', { session: 'someone-else' })
const working = typerCase('working', { status: 'working' })
const done = typerCase('done', { status: 'done' })
const doneWait = typerCase('done-then-working', { onClear: 'late', restoreAfterGets: 12, statusAfterClear: [...Array(12).fill('done'), 'working', 'working'] })
const noSess = typerCase('no-session', { noSession: true })
const unread = typerCase('unreadable-transcript', {}, { pre: (f) => fs.rmSync(f.transcript) })
const shrunk = typerCase('shrunk-transcript', {}, { pre: (f) => fs.writeFileSync(f.transcript, '{"type":"user"}\n') })
const grew = typerCase('grew', {}, { pre: (f) => fs.appendFileSync(f.transcript, jl({ type: 'user', timestamp: new Date(f.stopAt + 50).toISOString(), message: { content: 'hi' } })) })
// The turn's own final assistant entry, written after the Stop read the file's length but timestamped before the Stop
// began, as the asynchronous transcript writer lands it.
const lagging = typerCase('lagging-final-entry', {}, { pre: (f) => fs.appendFileSync(f.transcript, jl({ type: 'assistant', timestamp: new Date(f.stopAt - 101).toISOString(), message: { content: 'done\nauto-cycle: ready' } })) })
const untimed = typerCase('untimed-user-entry', {}, { pre: (f) => fs.appendFileSync(f.transcript, jl({ type: 'user', message: { content: 'hi' } })) })
const noStop = typerCase('no-stop-time', {}, { noStopAt: true })
const focused = typerCase('focused', { focusedGets: 3 })
const offWhile = typerCase('off-while-focused', { focusedGets: 100000 }, { pre: (f) => setShim(f, () => ({ appendAt: { n: 3, file: f.record, line: '- auto-cycle: off' } })) })
const laneIdle = typerCase('foreign-idle-while-focused', { focusedGets: 3 }, { pre: (f) => setShim(f, () => ({ appendAt: { n: 2, file: f.record, line: '- auto-cycle paused: session idle, waiting for you [session s-lane]' } })) })
const anyIdle = typerCase('untagged-idle-while-focused', { focusedGets: 3 }, { pre: (f) => setShim(f, () => ({ appendAt: { n: 2, file: f.record, line: '- auto-cycle paused: session idle, waiting for you' } })) })
const newPerm = typerCase('new-session-pause-at-clear', {}, { pre: (f) => setShim(f, () => ({ appendOnClear: { file: f.record, line: `- auto-cycle paused: waiting for your permission approval [session ${f.session}-new]` } })) })
const sys = typerCase('system-entries', {}, { pre: (f) => fs.appendFileSync(f.transcript, jl({ type: 'system', subtype: 'stop_hook_summary' }, { type: 'system', subtype: 'turn_duration' })) })
// Counted in reads, not milliseconds: herdr answers the old session for the first three reads after /clear.
const late = typerCase('late-session', { newSessionAfterGets: 3 })
const fail = typerCase('lookup-fails', { fail: true })
const contained = typerCase('contained', {}, { extraEnv: { DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'bridge') } })
const noRestore = typerCase('no-restore', { onClear: 'none' })
// A draft in the pane merged with the /clear, so the old session runs on: no restore file, herdr still reporting the
// old session at every read.
const didNotTake = typerCase('clear-did-not-take', { onClear: 'none', newSessionAfterGets: 1e9 })
const lookupLost = typerCase('lookup-fails-after-clear', { onClear: 'none', failAfterClear: true })
const stale = typerCase('stale-restore', { onClear: 'stale' })
const leftover = typerCase('leftover-restore', { onClear: 'none' }, { pre: (f) => write(restoreFile(f.pane), JSON.stringify({ session_id: 's-leftover', transcript_path: f.newTranscript })) })
const silent = typerCase('no-first-turn', { reply: false })
const runFails = typerCase('run-fails', { runFails: true })
// Unfocused from the fourth read on, so a typer blind to the paused line would go on to send.
const pausedSince = typerCase('paused-since-claim', { focusedGets: 3 }, { pre: (f) => setShim(f, () => ({ appendAt: { n: 2, file: f.record, line: '- auto-cycle paused: question: which way?' } })) })
// Launches the Stop hook never makes: [what, the field it lacks or mistypes, the argument from the good launch].
const BAD_LAUNCHES = [
  ['no pane', 'pane', (x) => JSON.stringify({ ...x, pane: undefined })],
  ['no session', 'session', (x) => JSON.stringify({ ...x, session: undefined })],
  ['no record', 'record', (x) => JSON.stringify({ ...x, record: undefined })],
  ['no transcript', 'transcript', (x) => JSON.stringify({ ...x, transcript: undefined })],
  ['no length', 'length', (x) => JSON.stringify({ ...x, length: undefined })],
  ['a string length', 'length', (x) => JSON.stringify({ ...x, length: String(x.length) })],
  ['no key line', 'keyLine', (x) => JSON.stringify({ ...x, keyLine: undefined })],
  ['key line 5.5', 'keyLine', (x) => JSON.stringify({ ...x, keyLine: 5.5 })],
  ['an argument that is not JSON', null, () => '{"pane": '],
]
const badLaunches = once(() => rows(BAD_LAUNCHES).map(([what, field, launch], i) => ({ what, field, launch, c: typerCase(`bad-launch-${i}`, {}, { launch })() })))
// Polls at TYPER_TIMES' 1 s, so its timeout is twice READ_BOUND of those polls.
const badTimes = typerCase('times-not-json', {}, { extraEnv: { DCTR_TYPER_TIMES: '{"poll": ' }, timeout: 2 * READ_BOUND * TYPER_TIMES.poll })
const laneBusy = typerCase('foreign-idle-then-working', { status: 'working' }, { pre: (f) => fs.appendFileSync(f.record, '- auto-cycle paused: session idle, waiting for you [session s-lane]\n') })
// A restore file at the /clear, herdr naming the old session at every read.
const herdrOld = typerCase('restore-herdr-old', { newSessionAfterGets: 1e9 })
// Focused for 20 reads (400 ms of polls, the restore and session bounds) before the /clear, then a restore file on the
// fifteenth read after it, or herdr naming the new session from the sixteenth.
const focusLateRestore = typerCase('focused-then-late-restore', { focusedGets: 20, onClear: 'late', restoreAfterGets: 15 })
const focusLateSession = typerCase('focused-then-late-session', { focusedGets: 20, newSessionAfterGets: 15 })
const restoreDir = typerCase('restore-path-a-directory', {}, { pre: (f) => fs.mkdirSync(restoreFile(f.pane), { recursive: true }) })
const recordGone = typerCase('record-removed', { focusedGets: 100000 }, { recordMayGo: true, pre: (f) => setShim(f, () => ({ removeAt: { n: 2, file: f.record } })) })
// The restore file written on the fifteenth read after the /clear and found on the next poll, 300 ms into the stage,
// where the resume line goes; then the reply on the tenth read after the resume line, 180 ms after it since the read
// right after a send waits nothing, under the 300 ms first-turn bound, and 480 ms after the /clear, past that bound
// counted from the /clear.
const lateReply = typerCase('late-restore-late-reply', { onClear: 'late', restoreAfterGets: 15, replyAfterGets: 10 })
const BUSY_REASON = 'could not type into the pane: the session stayed busy'

// clause 2a
test('normal: /clear once, then the resume line once, the cycle line "cycle 3 tree abc123" appended, no paused line, the state line still Open', () => {
  const c = normal()
  assert.equal(sends(c), '1,1', detail(c))
  assert.equal(JSON.stringify(c.cycled), CYCLE3, detail(c))
  assert.equal(c.paused.length, 0, detail(c))
  assert.equal(c.state, '- State: Open', detail(c))
})

// not an old clause: the mutant sweep's claim case
test('normal: the claim under key line 5 holds the typer\'s pid and its pane', () => {
  const c = normal()
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(claimFile(c.session, 5), 'utf8')), { pid: c.pid, pane: c.pane }, detail(c))
})

// clause 2a2
test('normal: herdr reports the new session after the /clear, and the resume line is sent only after that report', () => {
  const c = normal()
  const clearIdx = firstClear(c)
  assert.ok(c.calls.slice(clearIdx).some((x) => x.session === `${c.session}-new`), detail(c))
  assert.ok(c.calls.findIndex((x) => x.args[3] === RESUME_LINE) > c.calls.findIndex((x, i) => i > clearIdx && x.session === `${c.session}-new`), detail(c))
})

// clause 2b
test('the claim already reserved before launch: nothing sent, no herdr call, no paused line', () => {
  const c = taken()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(c.calls.length, 0, detail(c))
  assert.equal(c.paused.length, 0, detail(c))
})

// clause 2c
test('a stop file in the session\'s repo, and one only in the record\'s repo: nothing sent, no pane read, no cycle line, paused with R1 naming that repo', () => {
  const a = stopped(), b = stoppedRec()
  assert.equal(a.calls.filter((x) => x.args[1] === 'get').length, 0, detail(a))
  assert.equal(b.calls.filter((x) => x.args[1] === 'get').length, 0, detail(b))
  assert.equal(sends(a), '0,0', detail(a))
  assert.equal(sends(b), '0,0', detail(b))
  assert.equal(a.cycled.length, 0, detail(a))
  assert.equal(b.cycled.length, 0, detail(b))
  assert.equal(JSON.stringify(a.paused), JSON.stringify([`- auto-cycle paused: stopped by .doctrine/auto-cycle.stop in ${a.proj}`]), detail(a))
  assert.equal(JSON.stringify(b.paused), JSON.stringify([`- auto-cycle paused: stopped by .doctrine/auto-cycle.stop in ${b.recRoot}`]), detail(b))
})

// clause 2c2
test('a stop file the shim creates on herdr\'s third read while the pane stays focused: nothing sent, paused with R1, the pause alerted (two alert calls), at least three pane reads', () => {
  const c = stopLate()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(JSON.stringify(c.paused), JSON.stringify([`- auto-cycle paused: stopped by .doctrine/auto-cycle.stop in ${c.proj}`]), detail(c))
  assert.equal(c.alerts, 2, detail(c))
  assert.ok(c.calls.filter((x) => x.args[1] === 'get').length >= 3, detail(c))
})

// clause 2c3
test('a stop file beside a record ending in an off line, and beside one ending Exited: nothing sent, no paused line, no herdr call, exit 0', () => {
  for (const c of [stopOff(), stopExited()]) {
    assert.equal(sends(c), '0,0', detail(c))
    assert.equal(c.paused.length, 0, detail(c))
    assert.equal(c.calls.length, 0, detail(c))
    assert.equal(c.code, 0, detail(c))
  }
})

// clause 2u
test('a prompt and reply typed into the cleared session: /clear once, no resume, R16; only /clear\'s own entries: /clear and resume once, no pause; a new transcript in a missing folder: /clear once, no resume, R17 naming the transcript', () => {
  const a = takeover(), b = clearOnly(), c = newGone()
  assert.equal(sends(a), '1,0', detail(a))
  assert.equal(JSON.stringify(a.paused), R16, detail(a))
  assert.equal(sends(b), '1,1', detail(b))
  assert.equal(b.paused.length, 0, detail(b))
  assert.equal(sends(c), '1,0', detail(c))
  assert.equal(JSON.stringify(c.paused), R17_READ, detail(c))
})

// clause 2v
test('a user entry half-written into the new transcript and completed on the fourth read: /clear once, no resume, R16; a damaged line before the new transcript\'s last: /clear once, no resume, R17; a half-written entry ending the old transcript: nothing sent, R17', () => {
  const a = partNew(), b = damagedNew(), c = partOld()
  assert.equal(sends(a), '1,0', detail(a))
  assert.equal(JSON.stringify(a.paused), R16, detail(a))
  assert.equal(sends(b), '1,0', detail(b))
  assert.equal(JSON.stringify(b.paused), R17_READ, detail(b))
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(JSON.stringify(c.paused), R17_READ, detail(c))
})

// clause 2r2
test('a paused line appended after key line 5 before the typer starts: nothing sent, no herdr call, the one paused line and no second', () => {
  const c = pausedBefore()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(c.calls.length, 0, detail(c))
  assert.equal(c.paused.length, 1, detail(c))
})

// clause 2x
test('a sender\'s claim on the pane removed on the fourth read, and a claim file that does not parse removed the same way: no /clear before the removal, then /clear once and resume once, no pause', () => {
  for (const c of [claimed(), torn()]) {
    assert.equal(sends(c), '1,1', detail(c))
    assert.ok(removedAt(c) >= 0, detail(c))
    assert.ok(firstClear(c) > removedAt(c), detail(c))
    assert.equal(c.paused.length, 0, detail(c))
  }
})

// clause 2x2
test('a sender\'s claim held for 25 polls of 400 ms, every other timing a hundredth of its default: no /clear while it is held, then /clear once and resume once, no pause, exit 0', () => {
  const c = longClaim()
  assert.equal(sends(c), '1,1', detail(c))
  assert.ok(removedAt(c) >= CLAIM_POLLS, detail(c))
  assert.ok(firstClear(c) > removedAt(c), detail(c))
  assert.equal(c.paused.length, 0, detail(c))
  assert.equal(c.code, 0, detail(c))
})

// clause 2d
test('herdr reports another session before the /clear: nothing sent, R16', () => {
  const c = changed()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(JSON.stringify(c.paused), R16, detail(c))
})

// clause 2e
test('agent_status working at every read: nothing sent, R17 "the session stayed busy"', () => {
  const c = working()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(JSON.stringify(c.paused), '["- auto-cycle paused: could not type into the pane: the session stayed busy"]', detail(c))
})

// clause 2e2
test('agent_status done at every read: /clear once, resume once, no pause', () => {
  const c = done()
  assert.equal(sends(c), '1,1', detail(c))
  assert.equal(c.paused.length, 0, detail(c))
})

// clause 2e5
test('after /clear, done for twelve reads with no restore file, then working twice, then idle: /clear once, resume once, no pause', () => {
  const c = doneWait()
  assert.equal(sends(c), '1,1', detail(c))
  assert.equal(c.paused.length, 0, detail(c))
})

// clause 2e3
test('herdr reports no agent session: nothing sent, R17 "herdr could not read the pane"', () => {
  const c = noSess()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(JSON.stringify(c.paused), R17_LOOKUP, detail(c))
})

// clause 2e4
test('an old transcript removed before launch, and one rewritten shorter than the Stop\'s length: no /clear, R17 naming the transcript', () => {
  for (const c of [unread(), shrunk()]) {
    assert.equal(sends(c), '0,0', detail(c))
    assert.equal(JSON.stringify(c.paused), R17_READ, detail(c))
  }
})

// clause 2f2
test('an assistant entry past the Stop\'s length timestamped 101 ms before the Stop: /clear once, resume once, no pause', () => {
  const c = lagging()
  assert.equal(sends(c), '1,1', detail(c))
  assert.equal(c.paused.length, 0, detail(c))
})

// clause 2f3
test('a user entry past the Stop\'s length with no timestamp: nothing sent, R16; a launch with no stopAt: no herdr call, no paused line, no cycle line', () => {
  const a = untimed(), b = noStop()
  assert.equal(sends(a), '0,0', detail(a))
  assert.equal(JSON.stringify(a.paused), R16, detail(a))
  assert.equal(b.calls.length, 0, detail(b))
  assert.equal(b.paused.length, 0, detail(b))
  assert.equal(b.cycled.length, 0, detail(b))
})

// clause 2f
test('a user entry past the Stop\'s length timestamped 50 ms after the Stop: nothing sent, R16', () => {
  const c = grew()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(JSON.stringify(c.paused), R16, detail(c))
})

// clause 2g
test('focused for three reads, then unfocused: three focused reads and only reads before the first send, then /clear once and resume once', () => {
  const c = focused()
  const firstRun = c.calls.findIndex((x) => x.args[1] === 'run')
  assert.equal(sends(c), '1,1', detail(c))
  assert.equal(c.calls.slice(0, firstRun).filter((x) => x.focused === true).length, 3, detail(c))
  assert.ok(c.calls.slice(0, firstRun).every((x) => x.args[1] === 'get'), detail(c))
})

// clause 2h
test('an off line appended on the third read while the pane stays focused: nothing sent, no paused line, no cycle line, exit 0', () => {
  const c = offWhile()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(c.paused.length, 0, detail(c))
  assert.equal(c.cycled.length, 0, detail(c))
  assert.equal(c.code, 0, detail(c))
})

// clause 2h2
test('an idle pause tagged [session s-lane] appended on the second focused read: /clear once, resume once; the same pause untagged: nothing sent', () => {
  const a = laneIdle(), b = anyIdle()
  assert.equal(sends(a), '1,1', detail(a))
  assert.equal(sends(b), '0,0', detail(b))
})

// clause 2h3
test('a permission pause tagged with the new session appended as the /clear takes: /clear once, no resume', () => {
  const c = newPerm()
  assert.equal(c.clears, 1, detail(c))
  assert.equal(c.resumes, 0, detail(c))
})

// clause 2i
test('stop_hook_summary and turn_duration entries past the Stop\'s length: /clear once, resume once', () => {
  const c = sys()
  assert.equal(sends(c), '1,1', detail(c))
})

// clause 2j
test('herdr reports the old session for three reads after the /clear: /clear once, resume once, with a read after the /clear naming the old session', () => {
  const c = late()
  const clearIdx = firstClear(c)
  assert.equal(sends(c), '1,1', detail(c))
  assert.ok(c.calls.some((x, i) => i > clearIdx && x.session === c.session && x.args[1] === 'get'), detail(c))
})

// clause 2k
test('every herdr pane read fails: nothing sent, R17 "herdr could not read the pane"', () => {
  const c = fail()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(JSON.stringify(c.paused), R17_LOOKUP, detail(c))
})

// clause 2l
test('DCTR_VIEW_REQUEST_DIR set: no herdr call, no claim under key line 5 or any other for the session, no paused line, no cycle line', () => {
  const c = contained()
  // The claim a launch would reserve is keyed by the fixture's key line (5, typerCase's keyLine); none under any key.
  const claims = fs.readdirSync(autoCycleDir()).filter((n) => n.startsWith(`${c.session}.`) && n.endsWith('.claim'))
  assert.equal(c.calls.length, 0, detail(c))
  assert.equal(fs.existsSync(claimFile(c.session, 5)), false, detail(c))
  assert.equal(claims.length, 0, JSON.stringify(claims))
  assert.equal(c.paused.length, 0, detail(c))
  assert.equal(c.cycled.length, 0, detail(c))
})

// clause 2m
test('no restore file after the /clear, herdr reporting the new session: /clear once, no resume, the cycle line once, R14', () => {
  const c = noRestore()
  assert.equal(sends(c), '1,0', detail(c))
  assert.equal(JSON.stringify(c.cycled), CYCLE3, detail(c))
  assert.equal(JSON.stringify(c.paused), R14, detail(c))
})

// clause 2m2
test('no restore file after the /clear, herdr reporting the old session at every read: /clear once, no resume, no cycle line, R18 naming the old session', () => {
  const c = didNotTake()
  assert.equal(sends(c), '1,0', detail(c))
  assert.equal(c.cycled.length, 0, detail(c))
  assert.equal(JSON.stringify(c.paused), `["- auto-cycle paused: /clear did not take: session ${c.session} still running"]`, detail(c))
})

// clause 2m3
test('no restore file after the /clear and every herdr read after it failing: /clear once, no resume, no cycle line, R17 "herdr could not read the pane"', () => {
  const c = lookupLost()
  assert.equal(sends(c), '1,0', detail(c))
  assert.equal(c.cycled.length, 0, detail(c))
  assert.equal(JSON.stringify(c.paused), R17_LOOKUP, detail(c))
})

// clause 2n
test('a restore file written at the /clear naming the old session: /clear once, no resume, R14', () => {
  const c = stale()
  assert.equal(sends(c), '1,0', detail(c))
  assert.equal(JSON.stringify(c.paused), R14, detail(c))
})

// clause 2o
test('a restore file naming s-leftover left before launch and none written at the /clear: /clear once, no resume, R14', () => {
  const c = leftover()
  assert.equal(sends(c), '1,0', detail(c))
  assert.equal(JSON.stringify(c.paused), R14, detail(c))
})

// clause 2p
test('the new session never replies: /clear once, resume twice, R15', () => {
  const c = silent()
  assert.equal(sends(c), '1,2', detail(c))
  assert.equal(JSON.stringify(c.paused), '["- auto-cycle paused: resume typed twice, no reply from the new session"]', detail(c))
})

// clause 2q
test('every herdr pane run fails: no cycle line, one /clear tried, no resume, R17 "herdr could not send to the pane"', () => {
  const c = runFails()
  assert.equal(c.cycled.length, 0, detail(c))
  assert.equal(c.clears, 1, detail(c))
  assert.equal(c.resumes, 0, detail(c))
  assert.equal(JSON.stringify(c.paused), '["- auto-cycle paused: could not type into the pane: herdr could not send to the pane"]', detail(c))
})

// clause 2r
test('an untagged question pause appended on the second read: nothing sent, that paused line and no second', () => {
  const c = pausedSince()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(JSON.stringify(c.paused), '["- auto-cycle paused: question: which way?"]', detail(c))
})

// clause 2s
test('the changed, working, grew, lookup-fails, no-restore, clear-did-not-take, lookup-fails-after-clear, stale-restore and no-first-turn cases each make two alert calls; normal and paused-since-claim make none', () => {
  for (const c of [changed(), working(), grew(), fail(), noRestore(), didNotTake(), lookupLost(), stale(), silent()]) assert.equal(c.alerts, 2, `${c.session}: ${detail(c)}`)
  assert.equal(normal().alerts, 0, detail(normal()))
  assert.equal(pausedSince().alerts, 0, detail(pausedSince()))
})

// clause 2s2
test('the seven R17 lines of the working, lookup-fails, run-fails, no-session, unreadable, shrunk and lookup-fails-after-clear cases are each a fixed R17_WHY phrase, none holding herdr status or error text', () => {
  const phrases = rows(Object.values(R17_WHY)).map((w) => `- auto-cycle paused: could not type into the pane: ${w}`)
  const r17 = [working(), fail(), runFails(), noSess(), unread(), shrunk(), lookupLost()].flatMap((c) => c.paused)
  assert.equal(r17.length, 7, JSON.stringify(r17))
  assert.ok(r17.every((l) => phrases.includes(l)), JSON.stringify(r17))
  assert.ok(!r17.some((l) => /Command failed|blocked|working|boom/.test(l)), JSON.stringify(r17))
})

// clause 2t
test('the changed, working, grew, lookup-fails, no-restore, clear-did-not-take, lookup-fails-after-clear, stale-restore, no-first-turn and run-fails cases leave the state line Open and exit 0', () => {
  for (const c of [changed(), working(), grew(), fail(), noRestore(), didNotTake(), lookupLost(), stale(), silent(), runFails()]) {
    assert.equal(c.state, '- State: Open', `${c.session}: ${detail(c)}`)
    assert.equal(c.code, 0, `${c.session}: ${detail(c)}`)
  }
})

test('a launch with no pane, no session, no record, no transcript, no length, a string length, no key line, key line 5.5, or an argument that is not JSON: exit 0, no herdr call, no claim for the session, no paused line, no cycle line', () => {
  for (const { what, c } of badLaunches()) {
    const claims = fs.readdirSync(autoCycleDir()).filter((n) => n.startsWith(`${c.session}.`) && n.endsWith('.claim'))
    assert.equal(c.code, 0, `${what}: ${detail(c)}`)
    assert.equal(c.calls.length, 0, `${what}: ${detail(c)}`)
    assert.equal(claims.length, 0, `${what}: ${JSON.stringify(claims)}`)
    assert.equal(c.paused.length, 0, `${what}: ${detail(c)}`)
    assert.equal(c.cycled.length, 0, `${what}: ${detail(c)}`)
  }
})

test('DCTR_TYPER_TIMES that does not parse: /clear once, resume once, the cycle line "cycle 3 tree abc123", no pause, exit 0', () => {
  const c = badTimes()
  assert.equal(sends(c), '1,1', detail(c))
  assert.equal(JSON.stringify(c.cycled), CYCLE3, detail(c))
  assert.equal(c.paused.length, 0, detail(c))
  assert.equal(c.code, 0, detail(c))
})

test('agent_status working at every read: one toast naming repo proj and phase e8-fixture with the R17 busy reason, and one autocycle token call for the pane carrying that pause', () => {
  const c = working()
  const toasts = c.calls.filter((x) => x.args[0] === 'notification').map((x) => x.args), tokens = c.calls.filter((x) => x.args[1] === 'report-metadata').map((x) => x.args)
  assert.deepStrictEqual(toasts, [pauseToastArgs('proj', 'e8-fixture', BUSY_REASON)], detail(c))
  assert.deepStrictEqual(tokens, [autocycleTokenArgs(c.pane, pausedToken(BUSY_REASON))], detail(c))
})

test('an idle pause tagged [session s-lane] after key line 5, then working at every read: nothing sent, R17 busy written after it, one toast, for the R17 pause', () => {
  const c = laneBusy()
  const toasts = c.calls.filter((x) => x.args[0] === 'notification').map((x) => x.args)
  assert.equal(sends(c), '0,0', detail(c))
  assert.deepStrictEqual(c.paused, ['- auto-cycle paused: session idle, waiting for you [session s-lane]', `- auto-cycle paused: ${BUSY_REASON}`], detail(c))
  assert.deepStrictEqual(toasts, [pauseToastArgs('proj', 'e8-fixture', BUSY_REASON)], detail(c))
})

test('a restore file written at the /clear and herdr naming the old session at every read: /clear once, no resume, the cycle line once, R17 "herdr did not report the new session within 30 s"', () => {
  const c = herdrOld()
  assert.equal(sends(c), '1,0', detail(c))
  assert.equal(JSON.stringify(c.cycled), CYCLE3, detail(c))
  assert.deepStrictEqual(c.paused, [`- auto-cycle paused: could not type into the pane: ${R17_WHY.session}`], detail(c))
})

test('focused for 20 reads, then a restore file on the fifteenth read after the /clear, or herdr naming the new session from the sixteenth: /clear once, resume once, no pause', () => {
  for (const c of [focusLateRestore(), focusLateSession()]) {
    assert.equal(sends(c), '1,1', detail(c))
    assert.equal(c.paused.length, 0, detail(c))
  }
})

test('a restore file on the fifteenth read after the /clear and the reply on the tenth read after the resume line: /clear once, resume once, no pause', () => {
  const c = lateReply()
  assert.equal(sends(c), '1,1', detail(c))
  assert.equal(c.paused.length, 0, detail(c))
})

test('a directory where the pane\'s restore file goes: nothing sent, R17 "an unexpected error", exit 0', () => {
  const c = restoreDir()
  assert.equal(sends(c), '0,0', detail(c))
  assert.deepStrictEqual(c.paused, [`- auto-cycle paused: could not type into the pane: ${R17_WHY.error}`], detail(c))
  assert.equal(c.code, 0, detail(c))
})

test('the record removed on the second read while the pane stays focused: nothing sent, exit 0', () => {
  const c = recordGone()
  assert.equal(sends(c), '0,0', detail(c))
  assert.equal(c.code, 0, detail(c))
})

// ---------------------------------------------------------------- the prompt gate end to end

// The gate script run as each host runs it: the payload on stdin, TMPDIR and, given a pane, HERDR_PANE_ID. A block
// is stdout {"decision":"block","reason":...} and exit 0, the form both hosts honour (probe-ups U1, U4).
const gateScript = path.join(import.meta.dirname, 'dctr-promptgate.mjs')
// herdr-core, measured 2026-11-21: a core first started from a herdr TUI pane hands that pane's HERDR_* to every terminal it runs.
const CORE = { HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_WORKSPACE_ID: 'w2Z' }
function gateRun(name, payload, { restored, pane = `w9:p-${name}`, tmpdir, script = gateScript, raw, core = false } = {}) {
  const dir = tmpdir ?? path.join(tmp, 'gate', name)
  if (!tmpdir) fs.mkdirSync(dir, { recursive: true })
  const at = (fn) => { const was = process.env.TMPDIR; process.env.TMPDIR = dir; try { return fn() } finally { process.env.TMPDIR = was } }
  if (restored !== undefined && pane) at(() => write(restoreFile(pane), JSON.stringify({ session_id: restored, transcript_path: '/x.jsonl' })))
  const e = { ...env, TMPDIR: dir }
  // Given a pane, a herdr TUI pane's variables, which CORE then overrides for the herdr-core case.
  if (pane) Object.assign(e, { HERDR_PANE_ID: pane, HERDR_ENV: '1', TERM_PROGRAM: 'herdr' })
  if (core) Object.assign(e, CORE)
  const r = spawnSync(process.execPath, [script], { input: raw ?? JSON.stringify(payload), env: e, encoding: 'utf8', timeout: 20000 })
  exitedZero(r, 'the gate')
  // What the gate printed is its answer: stdout parsed whole as JSON, and stdout that does not parse fails as one.
  let out = null
  try { out = r.stdout === '' ? '' : JSON.parse(r.stdout) } catch { out = { unparsed: r.stdout } }
  // No gated marker where TMPDIR is not a directory (no file can sit under it) or none was written; one that does not parse throws.
  const gated = pane && fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() ? at(() => jsonOrAbsent(gatedFile(pane))) : null
  return { code: r.status, out, gated, err: r.stderr }
}
const assertBlocked = (g, what) => {
  const m = `${what}: ${JSON.stringify(g)}`
  assert.equal(g.code, 0, m)
  assert.equal(g.out?.decision, 'block', m)
  assert.match(g.out.reason, /auto-cycle/, m)
  assert.equal(Object.keys(g.out).length, 2, m)
}
const assertPassed = (g, what) => {
  const m = `${what}: ${JSON.stringify(g)}`
  assert.equal(g.code, 0, m)
  assert.equal(g.out, '', m)
  assert.equal(g.gated, null, m)
}
// A TMPDIR that is a regular file, and the gate copied away from the modules it imports.
const notDir = path.join(tmp, 'gate', 'not-a-dir'); write(notDir, 'x')
const lone = path.join(tmp, 'gate', 'lone'); fs.mkdirSync(lone, { recursive: true }); fs.copyFileSync(gateScript, path.join(lone, 'dctr-promptgate.mjs'))
const escaped = (p) => JSON.stringify(p).replace('(typed by doctrine', '\\u0028typed by doctrine')
const escAll = (raw) => raw.replaceAll('(typed by doctrine', '\\u0028typed by doctrine')
const SHAPES = { string: (m) => m, array: (m) => [m], object: (m) => ({ text: m }), number: () => 5 }
/** Every combination of prompt shape, marker place and form, and pane, for one host: { name, shape, form, pane, session, payload, raw }. */
const combos = (host, plain, resume) => {
  const out = []
  for (const [shape, make] of rows(Object.entries(SHAPES))) {
    for (const where of ['prompt', 'beside']) {
      if (where === 'prompt' && shape === 'number') continue
      for (const form of ['literal', 'escaped']) {
        for (const pane of ['none', 'old', 'fresh']) {
          const session = pane === 'old' ? plain.session_id : resume.session_id
          const payload = where === 'prompt' ? { ...resume, session_id: session, prompt: make(resume.prompt) } : { ...resume, session_id: session, prompt: make(plain.prompt), note: resume.prompt }
          const raw = form === 'escaped' ? escAll(JSON.stringify(payload)) : JSON.stringify(payload)
          out.push({ name: `${host}-c-${shape}-${where}-${form}-${pane}`, shape, form, pane, session, payload, raw })
        }
      }
    }
  }
  return out
}

// clause 2w
test('the gate on both hosts\' payloads: marked in the session the restore file names passes printing nothing; marked in the old session, with no restore file, or another session\'s blocks and writes the gated marker naming the payload\'s session; marked with no pane blocks; marked in herdr-core with the leaked pane\'s restore file naming the session blocks and writes no marker; unmarked, with no restore file or one naming another session, passes printing nothing', () => {
  for (const [host, plain, resume] of rows(HOSTS)) {
    const oldId = plain.session_id, newId = resume.session_id
    assertPassed(gateRun(`${host}-fresh`, resume, { restored: newId }), `${host} marked, fresh`)
    let g = gateRun(`${host}-old`, { ...resume, session_id: oldId })
    assertBlocked(g, `${host} marked, old session`); assert.equal(g.gated?.session_id, oldId, `${host} marked, old session`)
    g = gateRun(`${host}-norestore`, resume)
    assertBlocked(g, `${host} marked, no restore file`); assert.equal(g.gated?.session_id, newId, `${host} marked, no restore file`)
    g = gateRun(`${host}-other`, resume, { restored: oldId })
    assertBlocked(g, `${host} marked, another session's restore file`); assert.equal(g.gated?.session_id, newId, `${host} marked, another session's restore file`)
    assertBlocked(gateRun(`${host}-nopane`, resume, { restored: newId, pane: null }), `${host} marked, no pane`)
    g = gateRun(`${host}-core`, resume, { restored: newId, pane: CORE.HERDR_PANE_ID, core: true })
    assertBlocked(g, `${host} marked, herdr-core`); assert.equal(g.gated, null, `${host} marked, herdr-core`)
    assertPassed(gateRun(`${host}-plain`, plain), `${host} unmarked`)
    assertPassed(gateRun(`${host}-plain-other`, plain, { restored: newId }), `${host} unmarked, the restore file naming another session`)
  }
})

// clause 3w6
test('fixture: the herdr-core environment carries HC_TERMINAL_ID, a TERM_PROGRAM other than herdr, and the leaked HERDR_ENV=1 and pane id', () => {
  assert.ok(Boolean(CORE.HC_TERMINAL_ID), JSON.stringify(CORE))
  assert.notEqual(CORE.TERM_PROGRAM, 'herdr')
  assert.equal(CORE.HERDR_ENV, '1')
  assert.ok(Boolean(CORE.HERDR_PANE_ID), JSON.stringify(CORE))
})

// clause 2w2
test('the gate on both hosts with TMPDIR a regular file, copied alone away from its modules, or given stdin that is not JSON: a marked prompt blocks under each; an unmarked prompt exits 0 printing nothing under the first two', () => {
  for (const [host, plain, resume] of rows(HOSTS)) {
    assertBlocked(gateRun(`${host}-t1`, resume, { tmpdir: notDir }), `${host} marked, TMPDIR a file`)
    assertBlocked(gateRun(`${host}-t2`, resume, { script: path.join(lone, 'dctr-promptgate.mjs') }), `${host} marked, the modules missing`)
    assertBlocked(gateRun(`${host}-t3`, resume, { raw: `{"prompt":"${resume.prompt}"` }), `${host} marked, stdin not JSON`)
    const r = gateRun(`${host}-t4`, plain, { tmpdir: notDir })
    assert.equal(r.code, 0, `${host} unmarked, TMPDIR a file: ${JSON.stringify(r)}`)
    assert.equal(r.out, '', `${host} unmarked, TMPDIR a file: ${JSON.stringify(r)}`)
    assertPassed(gateRun(`${host}-t5`, plain, { script: path.join(lone, 'dctr-promptgate.mjs') }), `${host} unmarked, the modules missing`)
  }
})

// clause 2w4
test('the gate on both hosts: a marker JSON-escaped in the payload text, a marked prompt that is an array, and that array prompt in the session the restore file names each block and write the gated marker naming the payload\'s session; an unmarked array prompt passes printing nothing', () => {
  for (const [host, plain, resume] of rows(HOSTS)) {
    const old = { ...resume, session_id: plain.session_id }, arr = { ...old, prompt: [old.prompt] }
    let g = gateRun(`${host}-h1`, old, { raw: escaped(old) })
    assertBlocked(g, `${host} escaped`); assert.equal(g.gated?.session_id, old.session_id, `${host} escaped`)
    g = gateRun(`${host}-h2`, arr)
    assertBlocked(g, `${host} array prompt`); assert.equal(g.gated?.session_id, old.session_id, `${host} array prompt`)
    g = gateRun(`${host}-h4`, { ...resume, prompt: [resume.prompt] }, { restored: resume.session_id })
    assertBlocked(g, `${host} array prompt, fresh session`); assert.equal(g.gated?.session_id, resume.session_id, `${host} array prompt, fresh session`)
    assertPassed(gateRun(`${host}-h3`, { ...plain, prompt: [plain.prompt] }), `${host} unmarked array prompt`)
  }
})

// clause 3w4
test('fixture: on both hosts the escaped payload\'s text lacks the marker while its decoded prompt holds it, and the array payload\'s text holds the marker in a prompt that is not a string', () => {
  for (const [host, plain, resume] of rows(HOSTS)) {
    const old = { ...resume, session_id: plain.session_id }, arr = { ...old, prompt: [old.prompt] }
    assert.ok(!escaped(old).includes(RESUME_MARK), host)
    assert.ok(JSON.parse(escaped(old)).prompt.includes(RESUME_MARK), host)
    assert.ok(JSON.stringify(arr).includes(RESUME_MARK), host)
    assert.notEqual(typeof arr.prompt, 'string', host)
  }
})

// clause 2w5
test('the gate on both hosts over every prompt shape (string, array, object, number), marker place (the prompt, a field beside it) and form (literal, escaped), and pane (none, the old session\'s, the fresh session the restore file names): in the fresh session every payload whose prompt is a string passes printing nothing, the marker in that prompt or in the field beside it, literal or escaped; every other payload carrying the marker blocks and, with a pane, writes the gated marker naming its session; an unmarked prompt of each shape passes', () => {
  for (const [host, plain, resume] of rows(HOSTS)) {
    for (const c of combos(host, plain, resume)) {
      const r = gateRun(c.name, c.payload, { raw: c.raw, pane: c.pane === 'none' ? null : `w9:p-${c.name}`, ...(c.pane === 'fresh' ? { restored: resume.session_id } : {}) })
      if (c.shape === 'string' && c.pane === 'fresh') assertPassed(r, c.name)
      else { assertBlocked(r, c.name); if (c.pane !== 'none') assert.equal(r.gated?.session_id, c.session, c.name) }
    }
    for (const [shape, make] of rows(Object.entries(SHAPES))) assertPassed(gateRun(`${host}-c-${shape}-unmarked`, { ...plain, prompt: make(plain.prompt) }), `${host} ${shape} unmarked`)
  }
})

// clause 3w5
test('fixture: each escaped combination\'s text lacks the literal marker and each literal one holds it, on both hosts', () => {
  for (const [host, plain, resume] of rows(HOSTS)) {
    for (const c of rows(combos(host, plain, resume))) assert.equal(c.raw.includes(RESUME_MARK), c.form !== 'escaped', c.name)
  }
})

// clause 2w3
test('hooks.json registers the gate once, on UserPromptSubmit with a timeout of at least 30 s, and on no other event; the Codex install registers it once, on UserPromptSubmit with a timeout of at least 30 s', () => {
  const hj = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'hooks.json'), 'utf8')).hooks
  const gateEntries = (hj.UserPromptSubmit || []).flatMap((g) => g.hooks).filter((h) => /dctr-promptgate\.mjs/.test(h.command))
  const codexGate = CODEX_HOOKS.filter(([, script]) => script === 'dctr-promptgate.mjs')
  const m = JSON.stringify([gateEntries, codexGate])
  assert.equal(gateEntries.length, 1, m)
  assert.ok(gateEntries[0].timeout >= 30, m)
  assert.equal(codexGate.length, 1, m)
  assert.equal(codexGate[0][0], 'UserPromptSubmit', m)
  assert.ok(codexGate[0][2] >= 30, m)
  for (const [ev, gs] of Object.entries(hj)) assert.ok(ev === 'UserPromptSubmit' || !JSON.stringify(gs).includes('dctr-promptgate'), ev)
})

// ---------------------------------------------------------------- the fixtures carry it

const entriesAfter = (file, from) => fs.readFileSync(file).subarray(from).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const afterClear = (c) => c.calls.slice(c.calls.findIndex((x) => x.args[3] === '/clear') + 1).filter((x) => x.args[1] === 'get')

// clause 3a5
test('fixture: after the /clear the done-then-working shim served done twelve times, then working twice, then idle', () => {
  const c = doneWait()
  const served = afterClear(c).map((x) => x.status)
  assert.equal(JSON.stringify(served.slice(0, 15)), JSON.stringify([...Array(12).fill('done'), 'working', 'working', 'idle']), JSON.stringify(served))
})

// clause 3a6
test('fixture: the stop-file-while-waiting shim made the stop file in the session\'s repo, and herdr was read at least three times', () => {
  const c = stopLate()
  assert.ok(fs.existsSync(path.join(c.proj, '.doctrine/auto-cycle.stop')), 'stop fixture wrong')
  assert.ok(c.calls.filter((x) => x.args[1] === 'get').length >= 3, 'stop fixture wrong')
})

// clause 3a4
test('fixture: the lagging entry is the one entry past the Stop\'s length and is timestamped before the Stop; the grew entry is timestamped after it; the untimed entry has no timestamp', () => {
  const l = lagging.built(), g = grew.built(), u = untimed.built()
  assert.equal(entriesAfter(l.transcript, l.length).length, 1, 'K2 fixtures wrong')
  assert.ok(Date.parse(entriesAfter(l.transcript, l.length)[0].timestamp) < l.stopAt, 'K2 fixtures wrong')
  assert.ok(Date.parse(entriesAfter(g.transcript, g.length)[0].timestamp) > g.stopAt, 'K2 fixtures wrong')
  assert.ok(!('timestamp' in entriesAfter(u.transcript, u.length)[0]), 'K2 fixtures wrong')
})

// clause 3a2
test('fixture: the unreadable case has no old transcript, and the shrunk one is shorter than the recorded length', () => {
  assert.equal(fs.existsSync(unread.built().transcript), false, 'RB2 fixtures wrong')
  assert.ok(fs.statSync(shrunk.built().transcript).size < shrunk.built().length, 'RB2 fixtures wrong')
})

// clause 3a
test('fixture: the grew transcript holds a user entry past the Stop\'s length, and the system-entries one exactly two entries there, both system', () => {
  const g = grew.built(), s = sys.built()
  assert.ok(entriesAfter(g.transcript, g.length).some((e) => e.type === 'user'), 'fixture wrong')
  assert.equal(entriesAfter(s.transcript, s.length).length, 2, 'fixture wrong')
  assert.ok(entriesAfter(s.transcript, s.length).every((e) => e.type === 'system'), 'fixture wrong')
})

// clause 3b
test('fixture: the stale restore file names the old session, and the normal one the new session', () => {
  assert.equal(JSON.parse(fs.readFileSync(restoreFile(stale().pane), 'utf8')).session_id, stale().session, 'restore fixtures wrong')
  assert.equal(JSON.parse(fs.readFileSync(restoreFile(normal().pane), 'utf8')).session_id, `${normal().session}-new`, 'restore fixtures wrong')
})

// clause 3c2
test('fixture: the stop-file-off and stop-file-exited projects hold the stop file, the first record\'s last on/off line is off, and the second\'s state line is Exited', () => {
  const off = stopOff.built(), ex = stopExited.built()
  for (const c of [off, ex]) assert.ok(fs.existsSync(path.join(c.proj, '.doctrine/auto-cycle.stop')), c.proj)
  assert.equal(parseRecord(fs.readFileSync(off.record, 'utf8')).entries.filter((e) => e.sub === 'on' || e.sub === 'off').at(-1)?.sub, 'off')
  assert.equal(parseRecord(fs.readFileSync(ex.record, 'utf8')).state?.raw, '- State: Exited.')
})

// clause 3c3
test('fixture: the takeover transcript holds /clear\'s entries, then a user prompt and a reply; the clear-only one\'s non-meta user entries are /clear\'s command and the resume command; the unreadable one does not exist', () => {
  const t = fs.readFileSync(takeover().newTranscript, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(t.slice(0, 5).map((e) => e.type).join(','), 'user,user,system,user,assistant', JSON.stringify(t))
  const users = fs.readFileSync(clearOnly().newTranscript, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((e) => e.type === 'user' && !e.isMeta).map((e) => e.message.content)
  assert.equal(users.length, 2, JSON.stringify(users))
  assert.ok(users[0].startsWith('<command-name>/clear</command-name>'), JSON.stringify(users))
  assert.equal(users[1], '<command-message>doctrine:doctrine-resume</command-message>\n<command-name>/doctrine:doctrine-resume</command-name>\n<command-args>(typed by doctrine auto-cycle, not a ruling)</command-args>')
  assert.equal(fs.existsSync(path.join(tmp, 'no-such-dir', 'new.jsonl')), false)
})

// clause 3c4
test('fixture: PART does not parse and parses as a user entry once completed; the partial-new shim completes it on its fourth read after /clear\'s entries; the damaged transcript holds a non-empty line that does not parse; the partial-old transcript ends past the Stop\'s length in PART', () => {
  const lines = (file) => fs.readFileSync(file, 'utf8').split('\n')
  const pn = partNew.built(), dn = damagedNew.built(), po = partOld.built()
  assert.throws(() => JSON.parse(PART))
  assert.equal(JSON.parse(`${PART}}}`).type, 'user')
  assert.equal(JSON.parse(fs.readFileSync(path.join(pn.dir, 'shim.json'), 'utf8')).appendAt?.n, 4)
  assert.ok(lines(pn.newTranscript)[3].startsWith(PART), 'fixtures wrong')
  assert.ok(lines(dn.newTranscript).some((l) => { try { JSON.parse(l); return false } catch { return l.length > 0 } }), 'fixtures wrong')
  assert.ok(fs.statSync(po.transcript).size > po.length, 'fixtures wrong')
  assert.ok(fs.readFileSync(po.transcript, 'utf8').endsWith(PART), 'fixtures wrong')
})

// clause 3c5
test('fixture: in the paused-before record the ready line is line 5, the key line, and the paused line comes after it', () => {
  const t = fs.readFileSync(pausedBefore.built().record, 'utf8')
  const es = parseRecord(t).entries
  assert.equal(es.find((e) => e.sub === 'ready')?.line, 5, t)
  assert.ok(es.find((e) => e.sub === 'paused')?.line > 5, t)
})

// not an old clause: the key line each launch carries
test('fixture: the normal case launches with key line 5 and the record it built has the ready line as line 5, its last line; the Codex normal case launches with key line 7 and the record it built has the ready line as line 7, its last line', () => {
  const c = normal.built(), x = cNormal.built()
  const cl = c.recordText.split('\n'), xl = x.recordText.split('\n')
  assert.equal(JSON.parse(c.launch).keyLine, 5)
  assert.equal(cl[4], '- auto-cycle: ready')
  assert.deepStrictEqual(cl.slice(5), [''])
  assert.equal(JSON.parse(x.launch).keyLine, 7)
  assert.equal(xl[6], '- auto-cycle: ready')
  assert.deepStrictEqual(xl.slice(7), [''])
})

// clause 3c
test('fixture: the record-repo stop file sits in the record\'s repo, a folder holding a .git directory, and not in the session\'s', () => {
  const c = stoppedRec.built()
  assert.equal(fs.existsSync(path.join(c.proj, '.doctrine/auto-cycle.stop')), false, 'stop fixture wrong')
  assert.ok(fs.existsSync(path.join(c.recRoot, '.doctrine/auto-cycle.stop')), 'stop fixture wrong')
  assert.ok(fs.statSync(path.join(c.recRoot, '.git'), { throwIfNoEntry: false })?.isDirectory(), 'stop fixture wrong')
})

// clause 3d2
test('fixture: after the /clear the did-not-take shim answered the old session on at least two reads and every one and wrote no restore file; the no-restore one answered the new session on at least two reads and every one; the lookup-lost one was read at least once, every read failed, and it wrote no restore file', () => {
  const d = didNotTake(), n = noRestore(), l = lookupLost()
  const m = JSON.stringify(afterClear(d).map((x) => x.session))
  assert.ok(afterClear(d).length >= 2, m)
  assert.ok(afterClear(d).every((x) => x.session === d.session), m)
  assert.equal(fs.existsSync(restoreFile(d.pane)), false, m)
  assert.ok(afterClear(n).length >= 2, m)
  assert.ok(afterClear(n).every((x) => x.session === `${n.session}-new`), m)
  assert.ok(afterClear(l).length >= 1, m)
  assert.ok(afterClear(l).every((x) => x.session === undefined), m)
  assert.equal(fs.existsSync(restoreFile(l.pane)), false, m)
})

// clause 3d
test('fixture: the late-session shim answered the old session on exactly three reads after the /clear; the silent case\'s new transcript is empty and the normal one holds an assistant entry', () => {
  const c = late()
  const clearIdx = firstClear(c)
  assert.equal(c.calls.filter((x, i) => i > clearIdx && x.session === c.session).length, 3, 'shim fixtures wrong')
  assert.equal(fs.readFileSync(silent().newTranscript, 'utf8'), '', 'shim fixtures wrong')
  assert.ok(fs.readFileSync(normal().newTranscript, 'utf8').includes('"assistant"'), 'shim fixtures wrong')
  assert.ok(entriesAfter(normal().newTranscript, 0).some((e) => e.type === 'assistant'), 'shim fixtures wrong')
})

// clause 3x
test('fixture: each claim case\'s claim was held before the run and removed on the read after the held polls (fourth for the held and torn ones, twenty-sixth for the long one), the sender\'s claim is gone and no live claim holds the pane, the torn body does not parse, and 25 polls of 400 ms outlast eight times the longest other CLAIM_TIMES timing', () => {
  for (const [c, n] of [[claimed(), 4], [torn(), 4]]) {
    assert.equal(c.heldBefore, true, c.session)
    assert.equal(c.calls.filter((x) => x.args[1] === 'get').findIndex((x) => x.removed), n - 1, c.session)
    assert.equal(fs.existsSync(senderClaim(c)), false, c.session)
    assert.equal(paneClaimHeld(c.pane), false, c.session)
  }
  assert.throws(() => JSON.parse('{"pid": '))
  const lc = longClaim()
  assert.equal(lc.heldBefore, true, JSON.stringify([lc.heldBefore, removedAt(lc)]))
  assert.equal(lc.calls.filter((x) => x.args[1] === 'get').findIndex((x) => x.removed), CLAIM_POLLS, JSON.stringify([lc.heldBefore, removedAt(lc)]))
  assert.equal(fs.existsSync(senderClaim(lc)), false)
  assert.equal(paneClaimHeld(lc.pane), false)
  assert.ok(CLAIM_POLLS * CLAIM_TIMES.poll > 8 * Math.max(...Object.entries(CLAIM_TIMES).filter(([k]) => k !== 'poll').map(([, v]) => v)), JSON.stringify(CLAIM_TIMES))
})

// not an old clause: the fixture behind the mutant sweep's bad launches
test('fixture: each bad launch is not JSON or differs from the good launch in the one field it names, which is missing or not a finite integer where the typer reads one', () => {
  const good = { pane: 'w1:p', session: 's', transcript: '/t', length: 10, record: '/r', keyLine: 5, stopAt: 1 }
  for (const [what, field, launch] of rows(BAD_LAUNCHES)) {
    let got = null
    try { got = JSON.parse(launch(good)) } catch { /* not JSON */ }
    if (field === null) { assert.equal(got, null, what); continue }
    assert.deepStrictEqual(Object.keys(good).filter((k) => k !== field).map((k) => got[k]), Object.keys(good).filter((k) => k !== field).map((k) => good[k]), what)
    assert.ok(!Number.isInteger(got[field]), what)
  }
})

// not an old clause: the fixtures behind the mutant sweep's herdr-old, late-clock, restore-directory and record-removed cases
test('fixture: the herdr-old shim named the old session at every read after the /clear and wrote the restore file naming the new one; the late-restore and late-session shims read focused 20 times before the /clear; the directory case staged a directory at the restore path; the late-reply shim wrote the reply on the tenth read after the last resume line, by the typer\'s clock (the read after each send at once, each later read one poll on) inside the first-turn bound counted from that line and past it counted from the /clear; the record-removed shim removed the record on its second read', () => {
  const o = herdrOld()
  assert.ok(afterClear(o).length >= 2, detail(o))
  assert.ok(afterClear(o).every((x) => x.session === o.session), detail(o))
  assert.equal(JSON.parse(fs.readFileSync(restoreFile(o.pane), 'utf8')).session_id, `${o.session}-new`)
  for (const c of [focusLateRestore(), focusLateSession()]) assert.equal(c.calls.slice(0, firstClear(c)).filter((x) => x.focused === true).length, 20, detail(c))
  assert.ok(fs.statSync(restoreFile(restoreDir().pane)).isDirectory())
  const lr = lateReply(), iResume = lr.calls.findLastIndex((x) => x.args[3] === RESUME_LINE)
  assert.equal(lr.calls.slice(iResume).filter((x) => x.args[1] === 'get').findIndex((x) => x.replied), 9, detail(lr))
  // Polls waited before the reply: one fewer than the reads since a send, as the read right after it waits none.
  const getsTo = (from) => lr.calls.slice(from, lr.calls.findIndex((x) => x.replied) + 1).filter((x) => x.args[1] === 'get').length
  assert.ok((getsTo(iResume) - 1) * T.poll < T.firstTurn, detail(lr))
  assert.ok((getsTo(firstClear(lr)) - 2) * T.poll > T.firstTurn, detail(lr))
  const g = recordGone()
  assert.equal(g.calls.filter((x) => x.args[1] === 'get').findIndex((x) => x.removed), 1, detail(g))
  assert.equal(fs.existsSync(g.record), false)
})

// clause 3e
test('fixture: on both hosts the resume payload carries the marker and a session other than the plain prompt\'s, the plain prompt carries none, both are UserPromptSubmit; the TMPDIR stand-in is a regular file and the lone gate\'s folder holds the gate alone', () => {
  for (const [host, plain, resume] of rows(HOSTS)) {
    assert.ok(resume.prompt.includes('(typed by doctrine auto-cycle, not a ruling)'), host)
    assert.ok(!plain.prompt.includes('typed by doctrine auto-cycle'), host)
    assert.notEqual(resume.session_id, plain.session_id, host)
    assert.equal(resume.hook_event_name, 'UserPromptSubmit', host)
    assert.equal(plain.hook_event_name, 'UserPromptSubmit', host)
  }
  assert.ok(fs.statSync(notDir).isFile())
  assert.deepEqual(fs.readdirSync(lone), ['dctr-promptgate.mjs'])
})

// ---------------------------------------------------------------- the typer on Codex

// Copied from the typer-on-Codex cases of dctr-codex.hooks.selftest.mjs (its clause 1e section and the fixture proofs
// 3c, 3i and 3j those cases rest on). Each case is its own git repo, TMPDIR and herdr pane wX:p1, the old session's
// rollout the real Codex capture TUI_TURN, and a `herdr` shim of its own that logs every call and plays one Codex pane:
// pane texts are codex-cli 0.160.0 reads (PANE_0160_*): before the /clear, after it (the new chat's splash, nothing
// naming the old session), and a draft typed after it. The shim runs the real prompt gate on every resume line.
const OLD = '01a0e972-9d87-7ff1-be2f-23687e355bc9'
const CT = T
const cbin = path.join(tmp, 'codex-bin'); fs.mkdirSync(cbin)
fs.writeFileSync(path.join(cbin, 'herdr'), `#!/usr/bin/env node
const fs = require('fs')
const args = process.argv.slice(2)
// A failure of the shim's own (its state or log unreadable, a write that failed) is recorded beside its state for the
// test to throw on; a failed call the script asks for counts in st.failed.
try {
const st = JSON.parse(fs.readFileSync(process.env.SHIM_STATE, 'utf8'))
const save = () => fs.writeFileSync(process.env.SHIM_STATE, JSON.stringify(st))
fs.appendFileSync(process.env.SHIM_LOG, JSON.stringify(args) + '\\n')
// Past the bound every pane get and pane read fails, as a failed read does, and the stop file ends the wait on another claim.
const failed = () => {
  st.failed = (st.failed || 0) + 1; save()
  fs.mkdirSync(require('path').dirname(st.stopFile), { recursive: true }); fs.writeFileSync(st.stopFile, '')
  process.stderr.write('{"error":{"code":"server_error","message":"bound"}}\\n'); process.exit(1)
}
if (args[0] === 'pane' && args[1] === 'get') {
  st.gets = (st.gets || 0) + 1; save()
  if (st.gets > st.bound) failed()
  const session = st.resumed ? st.newSession : st.session
  console.log(JSON.stringify({ result: { pane: { pane_id: args[2], agent_status: st.status || 'done', focused: st.gets <= (st.focusedGets || 0), ...(session ? { agent_session: { value: session } } : {}) } } }))
} else if (args[0] === 'pane' && args[1] === 'read') {
  if (st.readFails) { st.failed = (st.failed || 0) + 1; save(); process.stderr.write('{"error":{"code":"server_error"}}\\n'); process.exit(1) }
  if (st.gets > st.bound) failed()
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
  else {
    // Codex 0.160.0: a cleared pane's first prompt starts the new chat, SessionStart (the restore file, unless the
    // restore hook stood down: onResume none; herdr's own hook names the session) running to its end before
    // UserPromptSubmit. A /clear that did not take leaves the prompt in the old session. Then the real prompt gate
    // judges the payload, and a blocked prompt runs no turn and writes no prompt (probe-ups U1, U2).
    if (st.cleared && !st.resumed) { st.resumed = true; if (st.onResume !== 'none') restore() }
    const session = st.cleared ? st.newSession : st.session
    const g = require('child_process').spawnSync(process.execPath, [st.gateScript], { input: JSON.stringify({ ...st.ups, session_id: session, prompt: args[3] }), env: { ...process.env, HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HC_TERMINAL_ID: '', HERDR_PANE_ID: args[2] }, encoding: 'utf8', timeout: 10000 })
    // The gate exits 0 on every path it owns, printing nothing (pass) or a decision. Any other run is no verdict:
    // recorded for the case to throw on, and the send fails.
    let verdict = null
    if (!g.error && g.status === 0) { if (g.stdout === '') verdict = 'pass'; else try { verdict = JSON.parse(g.stdout).decision } catch { /* no verdict */ } }
    if (verdict !== 'pass' && verdict !== 'block') {
      st.gateError = g.error ? String(g.error.message) : 'signal ' + g.signal + ', status ' + g.status + ', stdout ' + JSON.stringify(g.stdout) + ', stderr ' + JSON.stringify(g.stderr); save(); process.exit(2)
    }
    st.gate = [...(st.gate || []), { session, verdict, code: g.status }]
    save()
    if (verdict === 'pass') {
      // abort: the resume turn interrupted before any answer (st.abortLines, RESUME_ABORTED); silent: no answer yet.
      const lines = st.onResume === 'abort' ? st.abortLines : st.onResume === 'silent' || st.onResume === 'none' ? [msg('user', args[3])]
        : [...(st.firstLines || []), msg('user', args[3]), msg('user', '<skill>\\n<name>doctrine:doctrine-resume</name>'), msg('assistant', 'Resuming.')]
      fs.appendFileSync(st.newTranscript, lines.join('\\n') + '\\n')
    }
  }
}
} catch (e) { fs.appendFileSync(process.env.SHIM_STATE + '.err', String((e && e.stack) || e) + '\\n'); process.exit(3) }
process.exit(0)
`)
fs.chmodSync(path.join(cbin, 'herdr'), 0o755)
// git under an environment it owns: the caller's PATH and no other caller variable (a git hook's GIT_INDEX_FILE or GIT_DIR, a HOME or
// XDG_CONFIG_HOME whose ignore file would stage nothing), no global or system config, no hooks, no excludes file, and
// the fixture's files staged by name.
const genv = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: xdg, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
const git = (repo, ...args) => execFileSync('git', ['-C', repo, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.excludesFile=/dev/null', ...args], { encoding: 'utf8', env: genv, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }).trim()
// A CLAUDE_PROJECT_DIR naming another directory, which a Codex session can inherit: the typer takes its project from the
// launch argument, never from that variable.
const decoy = path.join(tmp, 'decoy'); fs.mkdirSync(decoy)
// A herdr TUI pane's variables, which the prompt gate the shim runs reads; the typer takes its pane from the launch
// argument.
const cenv = { ...baseEnv(cbin), HERDR_PANE_ID: 'wX:p1', HERDR_ENV: '1', TERM_PROGRAM: 'herdr', CLAUDE_CONFIG_DIR: path.join(tmp, 'config'), CLAUDE_PROJECT_DIR: decoy }
const cjl = (...ls) => ls.flat(Infinity).join('\n') + '\n'
const recLines = (f, re) => fs.readFileSync(f.record, 'utf8').split('\n').filter((l) => re.test(l))

/** A git repo with one commit, whose memory file names a handoff naming the record; `lines` follow the on line. */
function codexProject(name, { lines = [] } = {}) {
  const dir = path.join(tmp, 'fx', name), proj = path.join(dir, 'proj')
  fs.mkdirSync(proj, { recursive: true })
  git(proj, 'init', '-q'); write(path.join(proj, 'src.txt'), 'one\n'); write(path.join(proj, '.gitignore'), 'SESSION_MEMORY.md\ndocs/handoffs/\n')
  git(proj, 'add', '-f', 'src.txt', '.gitignore'); git(proj, 'commit', '-q', '-m', 'init')
  const record = path.join(proj, '.doctrine/records/r.md')
  write(record, ['# e10-fixture record', 'Wrapper: doctrine-code', '', '- State: Open', '- auto-cycle: on cap 10 tier 10000', ...lines, ''].join('\n'))
  write(path.join(proj, 'SESSION_MEMORY.md'), '# Session memory\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md | state: open\n')
  write(path.join(proj, 'docs/handoffs/h.md'), 'supersedes: none\nphase: `e10-fixture`, state: Open\nrecord: `.doctrine/records/r.md`\nwrapper: doctrine-code\n\n# Handoff\n')
  const shimLog = path.join(dir, 'shim.log'); fs.writeFileSync(shimLog, '')
  return { name, dir, proj, record, shimLog, shimState: path.join(dir, 'shim.json') }
}
/** One Codex typer case's fixture: the repo, the old rollout, an empty new one, the shim's script and the launch. */
function buildCodex(name, st = {}) {
  assert.ok(Object.keys(CT).length > 0, 'the timing table CT is empty')
  const f = codexProject(`typer-${name}`, { lines: [`- auto-cycle: warned ${OLD} 10000`, '- auto-cycle: ready'] })
  const caseTmp = path.join(f.dir, 'tmp'); fs.mkdirSync(caseTmp)
  const old = path.join(f.dir, 'sessions', `rollout-2026-09-28T18-52-46-${OLD}.jsonl`); write(old, cjl(rows(F.TUI_TURN)))
  const newT = path.join(f.dir, 'sessions', 'rollout-2026-09-28T19-17-00-new.jsonl')
  write(newT, '')
  const restorePath = path.join(caseTmp, 'dctr-autocycle', 'pane-wX_p1.restored'), gatedPath = path.join(caseTmp, 'dctr-autocycle', 'pane-wX_p1.gated')
  if (st.staleGated) write(gatedPath, JSON.stringify({ session_id: OLD, at: 1 }))
  const stagedGated = jsonOrAbsent(gatedPath)
  write(f.shimState, JSON.stringify({ session: OLD, newSession: 'new-1', status: 'done', before: F.PANE_0160_BEFORE, after: F.PANE_0160_CLEARED, onResume: 'write', restoreFile: restorePath, newTranscript: newT,
    gateScript: path.join(import.meta.dirname, 'dctr-promptgate.mjs'), ups: F.UPS_RESUME_0160, bound: READ_BOUND, stopFile: path.join(f.proj, '.doctrine/auto-cycle.stop'), ...st }))
  // The key line as the Stop computes it at launch (claimKey, as dctr-cycle.mjs does).
  const recordText = fs.readFileSync(f.record, 'utf8'), keyLine = claimKey(parseRecord(recordText).entries, OLD)
  const launch = JSON.stringify({ pane: 'wX:p1', session: OLD, transcript: old, length: fs.statSync(old).size, record: f.record, hash: 'h0', project: f.proj, n: 1, phase: 'e10-fixture', stopAt: Date.parse('2026-09-28T18:53:00Z'), keyLine, host: 'codex' })
  return { ...f, caseTmp, gatedPath, newT, stagedGated, launch, keyLine, recordText }
}
/** The typer run on Codex on a built fixture; a child that did not exit 0, or a shim that failed on its own, throws
 *  before any test asserts. */
function runCodex(f, env = {}) {
  const r = spawnSync(process.execPath, [typer, f.launch], { env: { ...cenv, TMPDIR: f.caseTmp, SHIM_LOG: f.shimLog, SHIM_STATE: f.shimState, DCTR_TYPER_TIMES: JSON.stringify(CT), ...env }, encoding: 'utf8', timeout: CHILD_MS })
  exitedZero(r, 'the typer')
  const shim = shimAfter(f, f.caseTmp, OLD)
  const calls = shimCalls(f.shimLog)
  const runs = calls.filter((c) => c[1] === 'run')
  const gate = shim.gate || []
  const gated = jsonOrAbsent(f.gatedPath)
  // The new rollout parsed line by line, a line that does not parse throwing: a turn is the shim's assistant "Resuming.".
  const turn = fs.readFileSync(f.newT, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .some((e) => e.payload?.type === 'message' && e.payload.role === 'assistant' && e.payload.content?.some((x) => x.text === 'Resuming.'))
  return { ...f, code: r.status, calls, sends: `${runs.filter((c) => c[3] === '/clear').length},${runs.filter((c) => c[3] === CODEX_RESUME_LINE).length}`,
    paused: recLines(f, /^- auto-cycle paused: /), cycled: recLines(f, /^- auto-cycle: cycle /), otherSends: runs.filter((c) => c[3] !== '/clear' && c[3] !== CODEX_RESUME_LINE),
    gate, gated, turn }
}
/** A Codex typer case: calling it runs the typer once; `.built()` is the fixture alone, with no typer run. */
function codexCase(name, st = {}, env = {}) {
  const built = once(() => buildCodex(name, st))
  const run = once(() => runCodex(built(), env))
  run.built = built
  return run
}
const td = (c) => `code ${c.code} sends ${c.sends} paused ${JSON.stringify(c.paused)} cycled ${JSON.stringify(c.cycled)} gate ${JSON.stringify(c.gate)} turn ${c.turn} calls ${JSON.stringify(c.calls.map((x) => x.slice(0, 2).join(' ')))}`
const R18_LINE = `["- auto-cycle paused: /clear did not take: session ${OLD} still running"]`
const R17_COMPOSER = '["- auto-cycle paused: could not type into the pane: the pane showed no composer within 30 s"]'
const SUBMITTED = F.PANE_0160_CLEARED.replace('› Ask Codex to do anything', '› hello there\n\n• Hi.\n\n› Ask Codex to do anything')
// The absent clock restarts when a composer shows: with the pane focused, RESET.before blank reads, the empty composer
// once, then RESET.after blank reads past the moment focus leaves (after RESET.focus polls), then the pane as codexCase
// stages it (PANE_0160_BEFORE). Counted from the first blank read it is past the session bound; counted from the
// restart it is not.
const RESET = { focus: 25, before: 12, after: 15 }
const RESET_SEQ = [...Array(RESET.before).fill(F.PANE_0160_BLANK), F.PANE_0160_BEFORE, ...Array(RESET.after).fill(F.PANE_0160_BLANK)]
const DRAFT_BEFORE = F.PANE_0160_BEFORE.replace('› Ask Codex to do anything', '› my own draft')
const RETRY_DRAFT = F.PANE_0160_CLEARED.replace('› Ask Codex to do anything', `› ${CODEX_RESUME_LINE}\n\n\n${F.INTERRUPTED_LINE}\n\n\n› my own draft`)

const cNormal = codexCase('normal')
const cNoTake = codexCase('notake', { clearTakes: false })
const cNoRestore = codexCase('norestore', { onResume: 'none' })
const cReadFail = codexCase('readfail', { readFails: true })
const cFocus = codexCase('focus', { focusedGets: 3 })
const cContained = codexCase('contained', {}, { DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'views') })
const cStale = codexCase('stale-gated', { staleGated: true })
const cDraft = codexCase('draft', { after: F.PANE_0160_DRAFT })
const cStarted = codexCase('started', { after: SUBMITTED, userStarts: true })
const cAtClear = codexCase('start-at-clear', { startAtClear: true })
// The new chat's rollout opening with the AGENTS.md block Codex injects (AGENTS_MD_TURN's real line) before the resume line.
const cAgents = codexCase('agents', { firstLines: [F.AGENTS_MD_TURN[1]] })
const cBlank = codexCase('blank-then-composer', { blankReads: Array(5).fill(F.PANE_0160_BLANK) })
const cBlankStays = codexCase('blank-stays', { blankStays: F.PANE_0160_BLANK })
const cBlankReset = codexCase('blank-reset', { focusedGets: RESET.focus, readSeq: RESET_SEQ })
const cInterrupted = codexCase('interrupted', { onResume: 'abort', abortLines: F.RESUME_ABORTED, afterResume: RETRY_DRAFT })
const cRetryDraft = codexCase('retry-draft', { onResume: 'silent', afterResume: RETRY_DRAFT })
const cInterruptedEmpty = codexCase('interrupted-empty', { onResume: 'abort', abortLines: F.RESUME_ABORTED, afterResume: RETRY_DRAFT.replace('› my own draft', '› Ask Codex to do anything') })
const cClearDraft = codexCase('clear-draft', { before: DRAFT_BEFORE, after: DRAFT_BEFORE })

// codex.hooks clause 1e
test('Codex, a /clear that took: /clear once and the $-resume line once, nothing else sent, the cycle line "cycle 1 tree h0", no pause, the gate passing it in new-1, a turn, no gated marker, a pane read before the /clear and another between it and the resume line, each read of the recent 80 lines of wX:p1', () => {
  const c = cNormal()
  const iClear = c.calls.findIndex((x) => x[1] === 'run' && x[3] === '/clear'), iResume = c.calls.findIndex((x) => x[1] === 'run' && x[3] === CODEX_RESUME_LINE)
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(c.otherSends.length, 0, td(c))
  assert.equal(JSON.stringify(c.cycled), '["- auto-cycle: cycle 1 tree h0"]', td(c))
  assert.equal(c.paused.length, 0, td(c))
  assert.equal(JSON.stringify(c.gate), '[{"session":"new-1","verdict":"pass","code":0}]', td(c))
  assert.ok(c.turn, td(c))
  assert.equal(c.gated, null, td(c))
  assert.ok(c.calls.slice(0, iClear).some((x) => x[1] === 'read'), td(c))
  assert.ok(c.calls.slice(iClear, iResume).some((x) => x[1] === 'read'), td(c))
  const reads = c.calls.filter((x) => x[1] === 'read')
  assert.deepStrictEqual(reads, reads.map(() => ['pane', 'read', 'wX:p1', '--source', 'recent', '--lines', '80']), td(c))
})

// codex.hooks clause 1e2
test('Codex, a /clear that did not take: /clear and the resume line once each, the gate blocking it in the old session, no turn, the gated marker naming the old session, no cycle line, R18 naming the old session, nothing else sent', () => {
  const c = cNoTake()
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.gate), `[{"session":"${OLD}","verdict":"block","code":0}]`, td(c))
  assert.ok(!c.turn, td(c))
  assert.equal(c.gated?.session_id, OLD, td(c))
  assert.equal(c.cycled.length, 0, td(c))
  assert.equal(JSON.stringify(c.paused), R18_LINE, td(c))
  assert.equal(c.otherSends.length, 0, td(c))
})

// codex.hooks clause 1e3
test('Codex, the resume line sent in the new chat and no restore file written: /clear and the resume line once each, the gate blocking it in new-1, R14, the cycle line once', () => {
  const c = cNoRestore()
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.gate), '[{"session":"new-1","verdict":"block","code":0}]', td(c))
  assert.equal(JSON.stringify(c.paused), '["- auto-cycle paused: cleared, but the new session did not start doctrine"]', td(c))
  assert.equal(c.cycled.length, 1, td(c))
})

// codex.hooks clause 1e4
test('Codex, every pane read failing before the /clear: nothing sent, R17 "herdr could not read the pane"', () => {
  const c = cReadFail()
  assert.equal(c.sends, '0,0', td(c))
  assert.equal(JSON.stringify(c.paused), '["- auto-cycle paused: could not type into the pane: herdr could not read the pane"]', td(c))
})

// codex.hooks clause 1e5
test('Codex, the pane focused for three reads: /clear and the resume line once each, more than three pane gets, no pause', () => {
  const c = cFocus()
  assert.equal(c.sends, '1,1', td(c))
  assert.ok(c.calls.filter((x) => x[1] === 'get').length > 3, td(c))
  assert.equal(c.paused.length, 0, td(c))
})

// codex.hooks clause 1e6
test('Codex, DCTR_VIEW_REQUEST_DIR set: no herdr call, nothing sent', () => {
  const c = cContained()
  assert.equal(c.calls.length, 0, td(c))
  assert.equal(c.sends, '0,0', td(c))
})

// codex.hooks clause 1e15
test('Codex, a gated marker naming the old session left before launch: /clear and the resume line once each, no pause', () => {
  const c = cStale()
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(c.paused.length, 0, td(c))
})

// codex.hooks clause 1e7
test('Codex, a draft in the new chat\'s composer after the /clear: /clear once, no resume line, R16, nothing else sent', () => {
  const c = cDraft()
  assert.equal(c.sends, '1,0', td(c))
  assert.equal(JSON.stringify(c.paused), R16, td(c))
  assert.equal(c.otherSends.length, 0, td(c))
})

// codex.hooks clause 1e8
test('Codex, the user\'s prompt submitted in the new chat at the /clear (restore file, herdr and rollout on new-1): /clear once, no resume line, R16', () => {
  const c = cStarted()
  assert.equal(c.sends, '1,0', td(c))
  assert.equal(JSON.stringify(c.paused), R16, td(c))
})

// codex.hooks clause 1e16
test('Codex, the restore file and herdr naming new-1 at the /clear with nothing typed: /clear and the resume line once each, no pause, the cycle line once, the gate passing it in new-1, a turn', () => {
  const c = cAtClear()
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(c.paused.length, 0, td(c))
  assert.equal(c.cycled.length, 1, td(c))
  assert.equal(JSON.stringify(c.gate), '[{"session":"new-1","verdict":"pass","code":0}]', td(c))
  assert.ok(c.turn, td(c))
})

// codex.hooks clause 1e9
test('Codex, the new chat\'s rollout opening with the injected AGENTS.md block: /clear and the resume line once each, no pause, the cycle line once', () => {
  const c = cAgents()
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(c.paused.length, 0, td(c))
  assert.equal(c.cycled.length, 1, td(c))
})

// codex.hooks clause 1e19
test('Codex, five blank pane reads after the /clear, then the empty composer: /clear and the resume line once each, no pause, the cycle line once, a turn, nothing else sent', () => {
  const c = cBlank()
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(c.paused.length, 0, td(c))
  assert.equal(c.cycled.length, 1, td(c))
  assert.ok(c.turn, td(c))
  assert.equal(c.otherSends.length, 0, td(c))
})

// codex.hooks clause 1e20
test('Codex, the pane blank at every read after the /clear: /clear once, no resume line, R17 naming the composer, nothing else sent, more than three pane reads', () => {
  const c = cBlankStays()
  assert.equal(c.sends, '1,0', td(c))
  assert.equal(JSON.stringify(c.paused), R17_COMPOSER, td(c))
  assert.equal(c.otherSends.length, 0, td(c))
  assert.ok(c.calls.filter((x) => x[1] === 'read').length > 3, td(c))
})

// codex.hooks clause 1e21
test('Codex, focused for 25 reads over 12 blank reads, the empty composer, then 15 blank reads: /clear and the resume line once each, no pause, nothing else sent, 29 pane reads before the /clear', () => {
  const c = cBlankReset()
  // One read per poll: every staged read, then the one showing the composer that lets the /clear go.
  const resetReads = c.calls.slice(0, c.calls.findIndex((x) => x[1] === 'run' && x[3] === '/clear')).filter((x) => x[1] === 'read').length
  const m = `reads before the /clear ${resetReads}, staged ${RESET_SEQ.length}; ${td(c)}`
  assert.equal(c.sends, '1,1', m)
  assert.equal(c.paused.length, 0, m)
  assert.equal(c.otherSends.length, 0, m)
  assert.equal(resetReads, RESET_SEQ.length + 1, m)
})

// codex.hooks clause 1e10
test('Codex, the resume turn interrupted before its first answer with a draft left in the composer: /clear and the resume line once each, R16, nothing else sent, the cycle line once', () => {
  const c = cInterrupted()
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.paused), R16, td(c))
  assert.equal(c.otherSends.length, 0, td(c))
  assert.equal(c.cycled.length, 1, td(c))
})

// codex.hooks clause 1e11
test('Codex, no first turn within the wait and a draft in the composer: /clear and the resume line once each, R16, nothing else sent', () => {
  const c = cRetryDraft()
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.paused), R16, td(c))
  assert.equal(c.otherSends.length, 0, td(c))
})

// codex.hooks clause 1e13
test('Codex, the resume turn interrupted before its first answer with the composer left empty: /clear and the resume line once each, R16, nothing else sent', () => {
  const c = cInterruptedEmpty()
  assert.equal(c.sends, '1,1', td(c))
  assert.equal(JSON.stringify(c.paused), R16, td(c))
  assert.equal(c.otherSends.length, 0, td(c))
})

// codex.hooks clause 1e12
test('Codex, a draft in the composer before the /clear: nothing sent, R16, nothing else sent', () => {
  const c = cClearDraft()
  assert.equal(c.sends, '0,0', td(c))
  assert.equal(JSON.stringify(c.paused), R16, td(c))
  assert.equal(c.otherSends.length, 0, td(c))
})

// The pane text's last line starting with ›, the composer's line; the status and shortcut lines below it are skipped.
const lastPrompt = (t) => t.split('\n').findLast((l) => l.startsWith('›'))

// codex.hooks clause 3c (its typer conjuncts)
test('fixture: the last › line of the 0.160.0 pane before and after the /clear is the empty composer\'s placeholder, and of the draft pane the draft; the stale-gated case staged a gated marker naming the old session and the normal case none', () => {
  assert.equal(lastPrompt(F.PANE_0160_BEFORE), '› Ask Codex to do anything')
  assert.equal(lastPrompt(F.PANE_0160_CLEARED), '› Ask Codex to do anything')
  assert.equal(lastPrompt(F.PANE_0160_DRAFT), '› draft text typed after clear, not')
  assert.equal(cStale.built().stagedGated?.session_id, OLD)
  assert.equal(cNormal.built().stagedGated, null)
})

// codex.hooks clause 3i
test('fixture: the blank read is a string with no › line, and the last › line of the cleared pane is the empty composer\'s placeholder', () => {
  assert.equal(typeof F.PANE_0160_BLANK, 'string')
  assert.equal(lastPrompt(F.PANE_0160_BLANK), undefined)
  assert.equal(lastPrompt(F.PANE_0160_CLEARED), '› Ask Codex to do anything')
})

// codex.hooks clause 3j
test('fixture: the staged reads are 12 blank reads, the empty composer, 15 blank reads, then the pane codexCase stages; the blank reads together exceed the session bound in polls and those after the composer do not; focus leaves during the second blank run, past the bound from the first blank read and inside it from the restart', () => {
  // Poll i (from 1) reads RESET_SEQ[i - 1] at CT.poll * (i - 1) ms; the pane is focused through poll RESET.focus.
  const boundPolls = CT.session / CT.poll, blank = (t) => lastPrompt(t) === undefined
  const firstUnfocused = RESET.focus + 1, restartPoll = RESET.before + 2
  const m = JSON.stringify({ len: RESET_SEQ.length, boundPolls, firstUnfocused, restartPoll })
  assert.equal(RESET_SEQ.length, RESET.before + 1 + RESET.after, m)
  assert.ok(RESET_SEQ.slice(0, RESET.before).every(blank), m)
  assert.equal(lastPrompt(RESET_SEQ[RESET.before]), '› Ask Codex to do anything', m)
  assert.ok(RESET_SEQ.slice(RESET.before + 1).every(blank), m)
  assert.equal(lastPrompt(F.PANE_0160_BEFORE), '› Ask Codex to do anything', m)
  assert.ok(RESET.before + RESET.after > boundPolls, m)
  assert.ok(RESET.after <= boundPolls, m)
  assert.ok(firstUnfocused > RESET.before + 1, m)
  assert.ok(firstUnfocused <= RESET_SEQ.length, m)
  assert.ok((firstUnfocused - 1) * CT.poll >= CT.session, m)
  assert.ok((RESET_SEQ.length - restartPoll) * CT.poll < CT.session, m)
})
