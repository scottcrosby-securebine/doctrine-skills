// node:test suite driving hooks/dctr-send.mjs, the sender (E15 Messages), end to end as the process its callers run:
// send, report, wake and wake-all on fixture runs. fixture() builds an orchestrator checkout, marked by an empty .git
// directory and not a git repository, whose project file names the Records path, a lane worktree (a git repository) whose kickoff chain names its record, a lane.log, and a `herdr`
// PATH shim that logs each call (among its fields argv and DCTR_CALLER, and on a pane read of a fixture that sets
// listDir the claims it can see) as it answers it, except a typing call
// other than /exit and the --resume line made under a reply delay (runDelayMs), which it logs before the delay; a call killed before its line is written
// leaves none. The shim plays the lane's pane, changing on a
// given pane read what that read reports or a file it appends to, and taking a given time over each read where a case
// asks. A test may then take a piece away as its case: the lane's .git, lane.log, or the kickoff chain. Each defect case (a warned session, another claim, a claim or claim directory that cannot be read, a failed or
// empty reading, no create line, an unreadable record, containment, an unhanded wake, a pane never ready) sits beside
// its known-good twin, and a sender that types nothing fails the twins that assert typing. A send or wake runs with TMPDIR set to its
// fixture's own directory, so the claims and restore files live there; wake-all starts with no TMPDIR (clean) or another
// directory, and a run that gets past its start takes its fixture's from <run>/tmpdir. The herdr-core tests run the
// sender against hooks/dctr-host.fake.mjs as herdr-app and hc, in a herdr-core terminal unless the title says the shell
// has no HC_TERMINAL_ID, with the herdr shim still on PATH so that any herdr call it made would be logged; the comment
// above them says what the fake plays. The tests whose titles start "clause 3" prove, without running the sender,
// that the fixtures carry what the clause 2 tests rest on, with the shim, git and the git shims where a proof needs
// them. This file ports hooks/dctr-send.selftest.mjs (deleted in 941cebb): a title starting "clause <id>:" whose id that
// file carried ports that clause, and its assertions hold every conjunct of that clause in that clause's order, some
// made stricter (2i, for one, asserts the unknown kind's exit code is 1) and 2x4 with one added (its first run not
// killed); the in-process clauses 2s and 3i are in hooks/dctr-send.test.mjs. A title starting "clause <id>:" whose id
// that file did not carry is a new test and ports no clause: 2a3 (a role name holding / or .), 2f2 (a reading whose
// session is empty), 2k2 (a meta user entry after the handoff) and 2x6b (retries spaced by the interval alone). A title
// with no clause id ports no clause: one starting "herdr-core" is a new test of the sender on a herdr-core run, and one
// starting "without the sender" proves, without running the sender, that the fixtures of the herdr-core tests above it
// carry what those tests rest on. A title names the case its fixture belongs to and the answer the test asserts for it,
// nothing beyond those inputs. A sender or wake-all this file spawns is killed with SIGKILL past
// 30 s or 60 s and then resolves with code null and killed true: a test asserting an exit code of 0 or 1 then fails,
// and an assertion that a run's code is only non-zero (2n, 2x11, 2x12, 2x14, 2x16, 2x17, 2x17b and the r3-P1 tests
// of a run with no <run>/host and one whose <run>/host names tmux) accepts it,
// so whether such a test fails on that run's kill rests on its other assertions; a
// failed spawn rejects. Every other child this file spawns itself has a timeout. Through sp a timeout or failed spawn
// throws; gitOf, which the clause 3l proofs run, returns spawnSync's result instead, so a gitOf call that times out
// fails the next assertion on its result that reads its error or status, while one reading only its output passes
// if git printed that output before the kill; a "times out" row asserts ETIMEDOUT; git absent
// from PATH is asserted as ENOENT, and the 1.5 s git shim probe asserts its own timeout. The git
// that handoffLanded runs in this process is bounded only where a test passes it timeoutMs, and the shims' own
// children are not bounded. Files go under a temp directory this file makes and removes. Every module-scope table, emptied, trips a
// test. The tests share fixtures and run in file order: some clause 3 tests read the fixture, and where they say so
// the shim log, that an earlier clause 2 test left, and others build a fixture of their own.

// A herdr-core terminal running the suite would hand every child that inherits this process's environment its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { RESUME_LINE, pausedLine, pauseReason, pauseCode, sessionWarned } from './dctr-pauses.mjs'
import { paneToken } from './dctr-naming.mjs'
import { laneOf } from './dctr-run.mjs'
import { transcriptEntries } from './dctr-typerstep.mjs'
import { mapPool } from './dctr-pool.mjs'
import { parseRecord } from './dctr-record.mjs'
import { autoCycleDir, stateDir, restoreFile, paneClaimHeld, handoffLanded } from './dctr-state.mjs'
import { sessionFileOf } from './dctr-host.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-send-int-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }))
const SEND = path.join(import.meta.dirname, 'dctr-send.mjs')
const NUDGE = 'Read your brief and your held folder, then act on them.'
const PANE = 'w1:p1'
// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the table is empty'); return r }
const LIMIT = { timeout: 30000, killSignal: 'SIGKILL' }
// spawnSync under LIMIT; a timeout or a failed spawn throws, so it is never read as an assertion's failure.
const sp = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { ...LIMIT, ...opts }); if (r.error) throw r.error; return r }

const SHIM = `#!/usr/bin/env node
const fs = require('fs'), path = require('path')
const dir = path.dirname(__dirname), st = path.join(dir, 'shim.json'), lg = path.join(dir, 'shim.log')
const a = process.argv.slice(2), s = JSON.parse(fs.readFileSync(st, 'utf8'))
const entry = { argv: a, caller: process.env.DCTR_CALLER ?? null, t: Date.now(), ppid: process.ppid }
const out = (o) => { fs.appendFileSync(lg, JSON.stringify(entry) + '\\n'); fs.writeFileSync(st, JSON.stringify(s)); process.stdout.write(JSON.stringify(o) + '\\n'); process.exit(0) }
const fail = (m) => { fs.appendFileSync(lg, JSON.stringify({ ...entry, failed: m }) + '\\n'); fs.writeFileSync(st, JSON.stringify(s)); process.stderr.write(m + '\\n'); process.exit(1) }
if (a[0] === 'pane' && a[1] === 'get') {
  if (s.listDir) entry.claims = fs.readdirSync(s.listDir).filter((f) => f.endsWith('.claim')).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(s.listDir, f), 'utf8')) } catch { return {} } })
  if (s.onFirstRead && !s.firstDone) { s.firstDone = true; fs.appendFileSync(s.onFirstRead.file, s.onFirstRead.line + '\\n'); entry.appended = true }
  s.gets = (s.gets || 0) + 1
  // A restore file the /clear's new session writes late: on the given pane read after the /clear, before the reply.
  if (s.restoreDue && --s.restoreDue.gets <= 0) { fs.mkdirSync(path.dirname(s.restoreDue.file), { recursive: true }); fs.writeFileSync(s.restoreDue.file, JSON.stringify({ session_id: s.restoreDue.session })); s.restoreDue = null }
  for (const x of s.events || []) if (x.n === s.gets) { if (x.file) fs.appendFileSync(x.file, x.line + '\\n'); if (x.session) s.panes[a[2]].session = x.session; entry.event = x.n }
  if (s.delayMs) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s.delayMs)
  if (s.paneGet === 'fail') fail('{"error":{"code":"server_error"}}')
  if (s.paneGet === 'empty') out({})
  const p = s.panes[a[2]]; if (!p) fail('{"error":{"code":"pane_not_found"}}')
  p.gets = (p.gets || 0) + 1
  for (const x of p.on || []) if (x.n === p.gets && x.rm) { fs.rmSync(x.rm, { force: true }); entry.removed = x.rm }
  if (p.failGets > 0) { p.failGets--; fail('{"error":{"code":"server_error"}}') }
  if (p.empty) out({})
  if (p.bare) { entry.status = 'bare'; out({ result: { pane: { pane_id: a[2], agent_status: 'working' } } }) }
  if (p.odd) { entry.status = 'odd'; out({ result: { pane: { pane_id: a[2], agent_status: 'unknown', agent_session: { value: 42 } } } }) }
  if (p.noAgent) { entry.status = 'no-agent'; out({ result: { pane: { pane_id: a[2], agent_status: 'unknown', focused: false, ...(p.noAgent === 'null' ? { agent_session: null } : {}) } } }) }
  const status = p.busyUntil > Date.now() ? 'working' : p.busy > 0 ? (p.busy--, 'working') : p.status
  entry.status = status
  out({ result: { pane: { pane_id: a[2], agent_status: status, focused: false, agent_session: { value: p.session } } } })
}
if ([['pane', 'run'], ['agent', 'prompt'], ['pane', 'send-text'], ['pane', 'send-keys']].some(([x, y]) => a[0] === x && a[1] === y)) {
  entry.typed = { pane: a[2], text: a.slice(3).join(' ') }
  const p = s.panes[a[2]], rf = s.restore?.[a[2]]
  // What the pane and its restore file name at the typing call, before this line changes either.
  if (p) entry.paneSession = p.session
  if (rf) { try { entry.restored = JSON.parse(fs.readFileSync(rf, 'utf8')).session_id } catch { entry.restored = null } }
  if (p && p.typeFail) fail('{"error":{"code":"server_error"}}')
  // A restart (L12): /exit leaves the pane with no agent session, unless exitIgnored; a line ending --resume <id> starts
  // that session again, idle, or resumeAs in its place, unless resumeFails.
  if (p && s.typeFailText === entry.typed.text) fail('{"error":{"code":"server_error"}}')
  const resume = / --resume (\\S+)$/.exec(entry.typed.text)
  if (p && (entry.typed.text === '/exit' || resume)) {
    // exitBare: after /exit the pane reads working with no agent session field, a reading that proves nothing.
    // exitOdd: it reads unknown with a session value that is not a string.
    if (!resume) { if (s.exitBare) p.bare = true; else if (s.exitOdd) p.odd = true; else if (!s.exitIgnored) p.noAgent = true } else if (!s.resumeFails) Object.assign(p, { noAgent: false, bare: false, odd: false, session: s.resumeAs || resume[1], status: 'idle', busy: 0, busyUntil: 0 })
    out({ result: {} })
  }
  if (p) { p.busy = s.busyAfterType || 0; if (s.busyAfterTypeMs) p.busyUntil = Date.now() + s.busyAfterTypeMs; if (entry.typed.text === '/clear' && s.clearSession) {
    p.session = s.clearSession
    if (s.delayAfterClearMs) s.delayMs = s.delayAfterClearMs
    // The new session's restore hook names it in the pane's restore file, at once or after restoreAfterGets pane reads.
    if (rf && s.restoreAfterGets) s.restoreDue = { file: rf, session: s.clearSession, gets: s.restoreAfterGets }
    else if (rf) { fs.mkdirSync(path.dirname(rf), { recursive: true }); fs.writeFileSync(rf, JSON.stringify({ session_id: s.clearSession })) }
  } }
  if (s.onType && entry.typed.text === s.onType.text) fs.appendFileSync(s.onType.file, s.onType.line + '\\n')
  // A slow reply: the line is delivered (logged) at once and the call returns only after runDelayMs.
  if (s.runDelayMs) { fs.appendFileSync(lg, JSON.stringify(entry) + '\\n'); fs.writeFileSync(st, JSON.stringify(s)); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s.runDelayMs); process.stdout.write('{"result":{}}\\n'); process.exit(0) }
}
out({ result: {} })
`

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t) }
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd, stdio: 'ignore', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' }, ...LIMIT })
const kickoff = (h) => `# memory\n\n## Next Session Kickoff\n\nhandoff: ${h} | state: open\n`
/** Run fn with TMPDIR set to the fixture's, as the sender's own process has it. */
const at = (fx, fn) => { const was = process.env.TMPDIR; process.env.TMPDIR = fx.T; try { return fn() } finally { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was } }

let n = 0
function fixture({ status = 'idle', session = 'S', laneRecord = '- State: Open\n', laneLog, shim = {} } = {}) {
  const dir = path.join(tmp, `f${++n}`), T = path.join(dir, 'tmp'); fs.mkdirSync(T, { recursive: true })
  const own = path.join(dir, 'own'); fs.mkdirSync(path.join(own, '.git'), { recursive: true })
  write(path.join(own, 'docs/PROJECT.md'), '# Project: fx\nState: Ruled\nRecords: .doctrine/records\n')
  write(path.join(own, 'SESSION_MEMORY.md'), kickoff('docs/handoffs/orch.md'))
  write(path.join(own, 'docs/handoffs/orch.md'), 'record: .doctrine/records/orch.md\n')
  const orchRecord = path.join(own, '.doctrine/records/orch.md'); write(orchRecord, 'wrapper: doctrine-orchestrate\n- State: Open\n')
  const run = path.join(own, '.doctrine/records/orchestrate')
  const lane = path.join(dir, 'lane')
  write(path.join(lane, '.gitignore'), 'docs/\nSESSION_MEMORY.md\n'); git(lane, 'init', '-q'); git(lane, 'add', '.'); git(lane, 'commit', '-qm', 'base')
  write(path.join(lane, 'SESSION_MEMORY.md'), kickoff('docs/handoffs/h.md'))
  const handoff = path.join(lane, 'docs/handoffs/h.md'); write(handoff, 'record: docs/records/a.md\n')
  const record = path.join(lane, 'docs/records/a.md'); write(record, laneRecord)
  const launch = `cd ${lane} && env DCTR_ROLE=a DCTR_RUN=${run} claude`
  write(path.join(run, 'lane.log'), laneLog ? laneLog(lane, launch) : `2026-11-08T09:00:00Z orchestrator create a ${PANE} ${lane} ${launch}\n`)
  const bin = path.join(dir, 'bin'); write(path.join(bin, 'herdr'), SHIM); fs.chmodSync(path.join(bin, 'herdr'), 0o755)
  write(path.join(dir, 'shim.json'), JSON.stringify({ panes: { [PANE]: { status, session, busy: 0 } }, restore: { [PANE]: at({ T }, () => restoreFile(PANE)) }, ...shim }))
  write(path.join(dir, 'shim.log'), '')
  return { dir, T, own, run, lane, handoff, record, orchRecord, bin }
}
const setShim = (fx, patch) => { const p = path.join(fx.dir, 'shim.json'); fs.writeFileSync(p, JSON.stringify({ ...JSON.parse(fs.readFileSync(p, 'utf8')), ...patch })) }
const shimLog = (fx) => fs.readFileSync(path.join(fx.dir, 'shim.log'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const typed = (fx) => shimLog(fx).filter((e) => e.typed).map((e) => `${e.typed.pane}|${e.typed.text}`)
const held = (fx, role = 'a') => { const d = path.join(fx.run, 'held', role); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => !f.startsWith('.')).sort().map((f) => path.join(d, f)) : [] }
const claims = (fx) => at(fx, () => fs.readdirSync(autoCycleDir()).filter((f) => f.endsWith('.claim')))
const relays = (fx) => parseRecord(fs.readFileSync(fx.orchRecord, 'utf8')).entries.filter((e) => e.kind === 'relay')
const nudged = (pane = PANE) => [`${pane}|${NUDGE}`]
const THREE = [`${PANE}|/clear`, `${PANE}|${RESUME_LINE}`, `${PANE}|${NUDGE}`]

const SCRUB = /^(DCTR_|HERDR_|CLAUDE_)/
/** The sender as a process, killed with SIGKILL past 30 s; a kill resolves with code null and killed true, a failed spawn rejects. */
function sender(fx, args, { env = {}, cwd = fx.own } = {}) {
  const e = Object.fromEntries(Object.entries(process.env).filter(([k]) => !SCRUB.test(k)))
  Object.assign(e, { PATH: `${fx.bin}:${process.env.PATH}`, TMPDIR: fx.T, DCTR_ROLE: 'orchestrator', DCTR_RUN: fx.run, DCTR_CALLER: 'orchestrator' }, env)
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k]
  return new Promise((resolve, reject) => {
    const t0 = Date.now(), c = spawn(process.execPath, [SEND, ...args], { cwd, env: e, stdio: ['ignore', 'pipe', 'pipe'] })
    let err = '', out = '', killed = false
    c.on('error', reject)
    c.stdout.on('data', (d) => { out += d }); c.stderr.on('data', (d) => { err += d })
    const kill = setTimeout(() => { killed = true; c.kill('SIGKILL') }, 30000)
    // killed only when the watchdog's timer fired before close and close reports SIGKILL.
    c.on('close', (code, signal) => {
      clearTimeout(kill)
      resolve({ code, killed: killed && signal === 'SIGKILL', out: out.trim(), err: err.trim(), pid: c.pid, took: Date.now() - t0, end: Date.now() })
    })
  })
}
const show = (fx, r) => JSON.stringify({ code: r?.code, out: r?.out, err: r?.err, typed: typed(fx), held: held(fx).map((f) => path.basename(f)), calls: shimLog(fx).map((e) => e.argv.slice(0, 3).join(' ')) })

// Wake fixtures: the gauge latch for each session, the restore file naming the pane's transcript, the handoff's mtime.
const ts = (ms) => new Date(ms).toISOString()
const asst = (ms) => ({ type: 'assistant', timestamp: ts(ms), message: { role: 'assistant', content: [{ type: 'text', text: 'working' }] } })
const toolResult = (ms) => ({ type: 'user', timestamp: ts(ms), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } })
const attach = (ms) => ({ type: 'attachment', timestamp: ts(ms), attachment: { type: 'hook_additional_context', content: ['context'] } })
const turn = (ms) => ({ type: 'user', timestamp: ts(ms), message: { role: 'user', content: NUDGE } })
function handed(fx, { latch, warnedAt, handoffAt, session, transcript }) {
  at(fx, () => {
    for (const s of latch) write(path.join(stateDir(s), 'gauge.json'), JSON.stringify({ session_id: s, warnedAt }))
    const tr = path.join(fx.dir, 'transcript.jsonl')
    write(tr, transcript.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n')
    write(restoreFile(PANE), JSON.stringify({ session_id: session, transcript_path: tr }))
  })
  fs.utimesSync(fx.handoff, handoffAt / 1000, handoffAt / 1000)
}
const memory = (fx) => path.join(fx.lane, 'SESSION_MEMORY.md')
const latchOf = (fx, s) => at(fx, () => { try { return JSON.parse(fs.readFileSync(path.join(stateDir(s), 'gauge.json'), 'utf8')).warnedAt } catch { return null } })
const pendingOf = (fx, role = 'a') => { try { return fs.readdirSync(path.join(fx.run, 'pending', role)).sort() } catch { return [] } }
/** A line the sender prints only when a wake typed every line it decided on. */
const WOKE = /^dctr-send: woke /m

const H = Date.now() - 600000
const before = H - 60000, after_ = H + 60000
const clean = [asst(H - 120000), toolResult(H + 1000), attach(H + 2000)]
const worked = [asst(H - 120000), turn(H + 1000), asst(H + 2000)]
const R16 = pausedLine(pauseReason('R16')), R17 = pausedLine(pauseReason('R17', 'herdr could not read the pane'))

// ---------------------------------------------------------------- the fixtures a clause 3 proof reads again

const idle = fixture()
const race = fixture()
setShim(race, { onFirstRead: { file: race.record, line: '- auto-cycle: warned S 20%' } })
const woken = fixture({ session: 'NEW', laneRecord: '- State: Open\n- auto-cycle: warned OLD 20%\n',
  laneLog: (lane, launch) => `2026-11-08T08:00:00Z orchestrator create a w9:p9 ${lane} ${launch}\n2026-11-08T09:00:00Z orchestrator create a ${PANE} ${lane} ${launch}\n2026-11-08T09:05:00Z orchestrator reset a HEAD\n` })
setShim(woken, { panes: { [PANE]: { status: 'idle', session: 'NEW', busy: 0 }, 'w9:p9': { status: 'idle', session: 'NEW', busy: 0 } } })
// A claim file that cannot be parsed, and a claim directory that can be written and not read: each counts as held.
const corrupt = fixture()
at(corrupt, () => write(path.join(autoCycleDir(), 'torn.claim'), '{"pid": '))
const unlisted = fixture()
const unlistedDir = at(unlisted, () => autoCycleDir())
const handedFx = fixture({ laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { busyAfterType: 2, clearSession: 'S-next' } })
handed(handedFx, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: [asst(H - 120000), asst(H + 1000), toolResult(H + 2000), attach(H + 3000)] })
const UNHANDED = [
  ['handoff older than the warning', { latch: ['S'], warnedAt: after_, transcript: clean, session: 'S' }, '- auto-cycle: warned S 20%\n', 'S'],
  ['warned S1, the pane on S2', { latch: ['S1', 'S2'], warnedAt: before, transcript: clean, session: 'S2' }, '- auto-cycle: warned S1 20%\n', 'S2'],
  ['an R16 paused line after the warning', { latch: ['S'], warnedAt: before, transcript: clean, session: 'S' }, `- auto-cycle: warned S 20%\n${R16}\n`, 'S'],
  ['a turn since the handoff, R17 after the warning', { latch: ['S'], warnedAt: before, transcript: worked, session: 'S' }, `- auto-cycle: warned S 20%\n${R17}\n`, 'S'],
  ['a turn since the handoff', { latch: ['S'], warnedAt: before, transcript: worked, session: 'S' }, '- auto-cycle: warned S 20%\n', 'S'],
  ['a damaged transcript line before the last', { latch: ['S'], warnedAt: before, transcript: [clean[0], '{"type":"assistant","timest', ...clean.slice(1)], session: 'S' }, '- auto-cycle: warned S 20%\n', 'S'],
  ['no restore file for the session', { latch: ['S'], warnedAt: before, transcript: clean, session: 'OTHER' }, '- auto-cycle: warned S 20%\n', 'S'],
]
const unhandedFx = UNHANDED.map(([label, h, lines, session]) => {
  const fx = fixture({ session, laneRecord: `- State: Open\n${lines}` })
  handed(fx, { handoffAt: H, ...h })
  return [label, fx, h, session]
})
const slow = fixture({ status: 'working', laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n' })
handed(slow, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
// Each wake reads the pane working on its first three reads, and on its second read something changes: the pane reports
// another session, an R16 paused line follows the warning, or the transcript starts a turn. The controls change nothing,
// and the handed-off control reads working twice more after its /clear and after its resume line, and not after its nudge.
const NOW = Date.now()
const DURING = [
  ['nothing changes', () => [], THREE],
  ['the pane reports another session', () => [{ n: 2, session: 'S2' }], []],
  ['an R16 paused line follows the warning', (fx) => [{ n: 2, file: fx.record, line: R16 }], []],
  ['the session starts a turn', (fx) => [{ n: 2, file: path.join(fx.dir, 'transcript.jsonl'), line: JSON.stringify(turn(NOW)) }], []],
  ['an unhanded pane reports another session', () => [{ n: 2, session: 'S2' }], [], '- State: Open\n'],
  ['an unhanded pane, nothing changes', () => [], nudged(), '- State: Open\n'],
]
const duringFx = DURING.map(([label, events, want, laneRecord = '- State: Open\n- auto-cycle: warned S 20%\n']) => {
  const fx = fixture({ laneRecord, shim: { busyAfterType: 2, clearSession: 'S-next' } })
  handed(fx, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
  setShim(fx, { panes: { [PANE]: { status: 'idle', session: 'S', busy: 3 } }, events: events(fx) })
  return [label, fx, want]
})
// Each pane read takes 6 s, so a wake whose reads are not bounded by its give-up runs past 12 s.
const slowShim = fixture({ status: 'working', laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { delayMs: 6000 } })
handed(slowShim, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
// A git on PATH that takes 15 s over every call: the wake's handoff test must not carry it past its give-up.
const realGit = execFileSync('which', ['git'], { encoding: 'utf8', ...LIMIT }).trim()
const GIT_SHIM = `#!/usr/bin/env node
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15000)
const r = require('child_process').spawnSync(${JSON.stringify(realGit)}, process.argv.slice(2), { stdio: 'inherit' })
process.exit(r.status ?? 1)
`
const slowGit = fixture({ laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { busyAfterType: 2, clearSession: 'S-next' } })
handed(slowGit, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
const slowGitBin = path.join(slowGit.dir, 'gitbin'); write(path.join(slowGitBin, 'git'), GIT_SHIM); fs.chmodSync(path.join(slowGitBin, 'git'), 0o755)

// ---------------------------------------------------------------- clause 2: the sender end to end

test('clause 2a: send to an idle lane: exit 0, one file under held/a/ holding the text, named <stamp>.<the sender\'s pid>.md, the nudge typed once, and its claim removed', async () => {
  const r = await sender(idle, ['send', 'a', 'hello lane'])
  const names = held(idle).map((f) => path.basename(f))
  assert.equal(r.code, 0, show(idle, r))
  assert.equal(names.length, 1, show(idle, r))
  assert.match(names[0], new RegExp(`^\\d{8}T\\d{9}Z\\.${r.pid}\\.md$`))
  assert.equal(fs.readFileSync(held(idle)[0], 'utf8'), 'hello lane')
  assert.deepEqual(typed(idle), nudged())
  assert.equal(claims(idle).length, 0)
})

test('clause 2a2: every call of that send carries DCTR_CALLER sender:orchestrator, the inherited orchestrator after sender:', () => {
  // The log read twice, as the old clause read it: once for a call, again for every call's caller.
  assert.ok(shimLog(idle).length > 0)
  const callers = shimLog(idle).map((e) => e.caller)
  assert.deepEqual(callers, callers.map(() => 'sender:orchestrator'))
})

// herdr-core (E20-D9b): the lane's create line names terminal t5, and herdr-app and hc are hooks/dctr-host.fake.mjs, in a
// bin of their own, whose hc get answers t5 with the Claude Code status the case sets (its `hcGet` key) and whose hc send
// is logged and changes nothing. The sender runs in terminal t1 (HC_TERMINAL_ID t1, TERM_PROGRAM ghostty), with
// CLAUDE_CONFIG_DIR under the fixture. The session a reading reports is the one t5's restore file names, which the case
// writes under the fixture's TMPDIR, or, for the never-cleared orchestrator below, t5's session file (E20-R51).
const coreBin = path.join(tmp, 'corebin')
for (const name of ['herdr-app', 'hc']) write(path.join(coreBin, name), `#!/bin/sh\nexec '${process.execPath}' '${path.join(import.meta.dirname, 'dctr-host.fake.mjs')}' "$0" "$@"\n`), fs.chmodSync(path.join(coreBin, name), 0o755)
function coreFixture({ state = 'idle', session = 'S', laneRecord } = {}) {
  const fx = fixture({ laneRecord, laneLog: (lane, launch) => `2026-11-08T09:00:00Z orchestrator create a t5 ${lane} ${launch}\n` })
  const st = path.join(fx.dir, 'core.json'), calls = path.join(fx.dir, 'core.calls')
  write(st, JSON.stringify({ n: 100, exec: false, focus: { tab: 'T1', pane: 'P1' }, hcGet: { status: state === null ? null : { app: 'claude-code', state } },
    spaces: [{ id: 'S1', name: 'proj', tabs: [{ id: 'T1', name: '1', panes: [{ pane: 'P1', terminal: 't1' }, { pane: 'P5', terminal: 't5' }] }] }], terminals: { t1: 'live', t5: 'live' } }))
  write(calls, '')
  if (session) at(fx, () => write(restoreFile('t5'), JSON.stringify({ session_id: session, transcript_path: null })))
  fx.coreEnv = { HC_TERMINAL_ID: 't1', TERM_PROGRAM: 'ghostty', CLAUDE_CONFIG_DIR: path.join(fx.dir, 'config'), DCTR_FAKE_STATE: st, DCTR_FAKE_CALLS: calls, DCTR_FAKE_OWNER: String(process.pid), PATH: `${coreBin}:${fx.bin}:${process.env.PATH}` }
  fx.coreLog = () => fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  return fx
}
const coreSent = (fx) => fx.coreLog().filter((c) => c.bin === 'hc' && c.args[0] === 'send').map((c) => c.args.slice(1).join('|'))
const CORE_SEND = [
  ['an idle terminal whose restore file names S', {}, ['t5|' + NUDGE]],
  ['a terminal reading done', { state: 'done' }, ['t5|' + NUDGE]],
  ['a terminal reading working', { state: 'working' }, []],
  ['a terminal with no restore file, so no session', { session: null }, []],
  ['a terminal hc reports no agent on (status null), its restore file naming S', { state: null }, []],
  ['an idle terminal whose session S a warned line names', { laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n' }, []],
]
test('herdr-core send, sender in terminal t1 and the lane on t5: exit 0, the message held, no herdr call, every hc get of t5, and the nudge typed by hc send t5 for an idle or done terminal whose restore file names S and no warned line names it; nothing typed for one reading working, one with no restore file, one hc reports no agent on, or one whose session a warned line names (E20-D9b)', async () => {
  for (const [label, opts, want] of rows(CORE_SEND)) {
    const fx = coreFixture(opts)
    const r = await sender(fx, ['send', 'a', 'hello lane'], { env: fx.coreEnv })
    assert.equal(r.code, 0, `${label}: ${show(fx, r)}`)
    assert.equal(held(fx).length, 1, label)
    assert.deepEqual(coreSent(fx), want, `${label}: ${JSON.stringify(fx.coreLog())}`)
    assert.equal(shimLog(fx).length, 0, label)
    assert.ok(fx.coreLog().some((c) => c.bin === 'hc' && c.args[0] === 'get' && c.args[1] === 't5'), label)
    assert.deepEqual(pendingOf(fx), want.length ? [] : [path.basename(held(fx)[0])], label)
  }
})
test('herdr-core wake of an idle terminal on t5 whose session S no warned line names: exit 0, the nudge alone typed by hc send t5, no herdr call', async () => {
  const fx = coreFixture()
  const r = await sender(fx, ['wake', 'a'], { env: fx.coreEnv })
  assert.equal(r.code, 0, show(fx, r))
  assert.match(r.out, /woke t5: nudged/)
  assert.deepEqual(coreSent(fx), ['t5|' + NUDGE])
  assert.equal(shimLog(fx).length, 0)
})
// r8-F1: clause 2q on herdr-core. A bin first on PATH whose hc takes 6 s over every get, then runs the fake.
const slowCoreBin = path.join(tmp, 'slowcorebin')
write(path.join(slowCoreBin, 'hc'), `#!/bin/sh\n[ "$1" = get ] && sleep 6\nexec '${path.join(coreBin, 'hc')}' "$@"\n`), fs.chmodSync(path.join(slowCoreBin, 'hc'), 0o755)
const slowCore = coreFixture({ state: 'working' })
slowCore.slowEnv = { ...slowCore.coreEnv, PATH: `${slowCoreBin}:${slowCore.coreEnv.PATH}` }
test('herdr-core wake of a terminal on t5 reading working, whose hc takes 6 s over every get: exit 0 no sooner than 9.5 s and by 10.8 s, typing nothing, its reads bounded by the time left (r8-F1, clause 2q in herdr-core)', async () => {
  const r = await sender(slowCore, ['wake', 'a'], { env: slowCore.slowEnv })
  assert.equal(r.code, 0, show(slowCore, r))
  assert.ok(r.took >= 9500, `${r.took} ms`)
  assert.ok(r.took <= 10800, `${r.took} ms`)
  assert.deepEqual(coreSent(slowCore), [])
})
test('without the sender, the slow hc on the r8-F1 fixture\'s PATH takes at least 6 s over hc get t5 and answers it as the fake does, reading working', () => {
  const t0 = Date.now()
  const out = execFileSync('hc', ['get', 't5'], { encoding: 'utf8', env: { ...process.env, ...slowCore.slowEnv }, timeout: 20000 })
  assert.ok(Date.now() - t0 >= 6000, `${Date.now() - t0} ms`)
  assert.equal(JSON.parse(out).status?.state, 'working', out)
})
test('without the sender, the herdr-core fixture answers hc get t5 with the status its case sets and logs the call, and t5\'s restore file under the fixture\'s TMPDIR names S, or is absent for the no-session case', () => {
  for (const [label, opts] of rows(CORE_SEND)) {
    const fx = coreFixture(opts)
    const got = JSON.parse(spawnSync(path.join(coreBin, 'hc'), ['get', 't5'], { encoding: 'utf8', env: { ...process.env, ...fx.coreEnv }, ...LIMIT }).stdout)
    assert.deepEqual(got.status, opts.state === null ? null : { app: 'claude-code', state: opts.state ?? 'idle' }, label)
    assert.deepEqual(fx.coreLog(), [{ bin: 'hc', args: ['get', 't5'] }], label)
    const rf = at(fx, () => { try { return JSON.parse(fs.readFileSync(restoreFile('t5'), 'utf8')).session_id } catch { return null } })
    assert.equal(rf, opts.session === null ? null : 'S', label)
  }
})

test('clause 2b: a warned line naming the pane\'s session, written while the first pane read answers: exit 0, the message held, nothing typed (D6)', async () => {
  const r = await sender(race, ['send', 'a', 'hello lane'])
  assert.equal(r.code, 0, show(race, r))
  assert.equal(held(race).length, 1)
  assert.equal(typed(race).length, 0, show(race, r))
})

test('clause 2c: a lane woken by hand, its warned line naming an earlier session: exit 0, the nudge typed once into the pane its latest create line names, and no call names w9:p9 (D97)', async () => {
  const r = await sender(woken, ['send', 'a', 'hello lane'])
  assert.equal(r.code, 0, show(woken, r))
  assert.deepEqual(typed(woken), nudged())
  assert.equal(shimLog(woken).some((e) => e.argv.includes('w9:p9')), false)
})

const LIVE = [true, false]
test('clause 2d: another claim on the pane with a live pid: send and wake type nothing; the same claim whose pid is dead does not hold, and each nudges; every run exits 0 and the send holds its message (D96)', async () => {
  for (const live of rows(LIVE)) {
    const fx = fixture(), label = live ? 'live' : 'dead'
    // A live pid is this suite's; a dead one is a process that has already exited.
    const pid = live ? process.pid : sp('true', []).pid
    at(fx, () => write(path.join(autoCycleDir(), `sender-${pid}.${paneToken(PANE)}.claim`), JSON.stringify({ pid, pane: PANE })))
    // Each command judged on its own lines, so a check that only one of them reads is seen to.
    const want = live ? [] : nudged()
    const s = await sender(fx, ['send', 'a', 'hello lane']), afterSend = typed(fx)
    assert.equal(s.code, 0, `${label} send: ${show(fx, s)}`)
    assert.equal(held(fx).length, 1, `${label} send`)
    assert.deepEqual(afterSend, want, `${label} send`)
    const w = await sender(fx, ['wake', 'a'])
    assert.equal(w.code, 0, `${label} wake: ${show(fx, w)}`)
    assert.deepEqual(typed(fx).slice(afterSend.length), want, `${label} wake`)
  }
})

test('clause 2d2: a claim file that cannot be parsed, or a claim directory that cannot be read: send and wake exit 0 and type nothing, and the message is held (SS3)', async () => {
  fs.chmodSync(unlistedDir, 0o300)
  try {
    for (const [label, fx] of rows([['a torn claim', corrupt], ['an unreadable claim directory', unlisted]])) {
      const r = await sender(fx, ['send', 'a', 'hello lane']), w = await sender(fx, ['wake', 'a'])
      assert.equal(r.code, 0, `${label}: ${show(fx, r)}`)
      assert.equal(w.code, 0, `${label}: ${show(fx, w)}`)
      assert.equal(held(fx).length, 1, label)
      assert.equal(typed(fx).length, 0, label)
    }
  } finally { fs.chmodSync(unlistedDir, 0o700) }
})

test('clause 2e: the sender takes its claim before it reads the pane: exit 0, and every pane read finds a claim naming the pane with the sender\'s pid (D147)', async () => {
  const fx = fixture()
  setShim(fx, { listDir: at(fx, () => autoCycleDir()) })
  const r = await sender(fx, ['send', 'a', 'hello lane'])
  const gets = shimLog(fx).filter((e) => e.argv[1] === 'get')
  assert.equal(r.code, 0, show(fx, r))
  assert.ok(gets.length > 0)
  for (const e of gets) assert.ok((e.claims || []).some((c) => c.pane === PANE && c.pid === r.pid), JSON.stringify(e.claims))
})

const UNKNOWN = [['pane get fails', (fx) => setShim(fx, { paneGet: 'fail' })], ['pane get prints {}', (fx) => setShim(fx, { paneGet: 'empty' })],
  ['the pane working', (fx) => setShim(fx, { panes: { [PANE]: { status: 'working', session: 'S', busy: 0 } } })],
  ['no create line for a', (fx) => write(path.join(fx.run, 'lane.log'), `2026-11-08T09:00:00Z orchestrator create b ${PANE} ${fx.lane} cd ${fx.lane}\n`)],
  ['no lane.log', (fx) => fs.rmSync(path.join(fx.run, 'lane.log'))],
  ['the record unreadable', (fx) => fs.rmSync(fx.record)]]
test('clause 2f: a failed or empty pane reading, a pane not ready, no create line for the role, no lane.log, or an unreadable record: exit 0, the message held, nothing typed (D98, D197, D198)', async () => {
  for (const [label, prep] of rows(UNKNOWN)) {
    const fx = fixture(); prep(fx)
    const r = await sender(fx, ['send', 'a', 'hello lane'])
    assert.equal(r.code, 0, `${label}: ${show(fx, r)}`)
    assert.equal(held(fx).length, 1, label)
    assert.equal(typed(fx).length, 0, `${label}: ${show(fx, r)}`)
  }
})

test('clause 2g: contained: send and wake exit 0, send holds the message, and neither makes a call (D99)', async () => {
  const fx = fixture(), env = { DCTR_VIEW_REQUEST_DIR: path.join(fx.dir, 'vr') }
  const rCont = await sender(fx, ['send', 'a', 'hello lane'], { env })
  const rContWake = await sender(fx, ['wake', 'a'], { env })
  assert.equal(rCont.code, 0, show(fx, rCont))
  assert.equal(rContWake.code, 0, show(fx, rContWake))
  assert.equal(held(fx).length, 1)
  assert.equal(shimLog(fx).length, 0)
})

test('clause 2h: DCTR_CALLER=watcher: a send and a wake exit 0 and every call of each carries sender:watcher (D161)', async () => {
  const fx = fixture()
  const s = await sender(fx, ['send', 'a', 'x'], { env: { DCTR_CALLER: 'watcher' } }), w = await sender(fx, ['wake', 'a'], { env: { DCTR_CALLER: 'watcher' } })
  assert.equal(s.code, 0, show(fx, s))
  assert.equal(w.code, 0, show(fx, w))
  // The log read twice, as the old clause read it: once for a call, again for every call's caller.
  assert.ok(shimLog(fx).length > 0)
  const callers = shimLog(fx).map((e) => e.caller)
  assert.deepEqual(callers, callers.map(() => 'sender:watcher'))
})

const BODY = `l1 'q' "d" $x \\\n\nl3\n`
const KINDS = ['report', 'question', 'request']
test('clause 2i: report: one inbox file per kind named <stamp>.<that sender\'s pid>-<role>-<kind>.md; an unknown kind exits non-zero and writes nothing; held and inbox files hold the text byte for byte (D100, D101)', async () => {
  const body = fixture({ status: 'working' })
  const rBody = await sender(body, ['send', 'a', BODY])
  const pids = {}, rep = {}
  for (const k of rows(KINDS)) { rep[k] = await sender(body, ['report', k, k === 'report' ? BODY : `a ${k}`], { env: { DCTR_ROLE: 'a', DCTR_CALLER: 'a' }, cwd: body.lane }); pids[k] = rep[k].pid }
  const inbox = () => (fs.existsSync(path.join(body.run, 'inbox')) ? fs.readdirSync(path.join(body.run, 'inbox')).filter((f) => !f.startsWith('.')).sort() : [])
  const got = inbox()
  const bogus = await sender(body, ['report', 'bogus', 'x'], { env: { DCTR_ROLE: 'a', DCTR_CALLER: 'a' }, cwd: body.lane })
  const reportFile = got.find((f) => f.endsWith('-a-report.md'))
  assert.equal(rBody.code, 0, show(body, rBody))
  for (const k of KINDS) assert.equal(rep[k].code, 0, `${k}: ${rep[k].err}`)
  assert.equal(got.length, 3, JSON.stringify(got))
  for (const f of got) {
    const m = /^\d{8}T\d{9}Z\.(\d+)-a-(report|question|request)\.md$/.exec(f)
    assert.ok(m, f)
    assert.equal(Number(m[1]), pids[m[2]], f)
  }
  assert.equal(bogus.code, 1)
  assert.equal(inbox().length, 3)
  assert.equal(fs.readFileSync(held(body)[0], 'utf8'), BODY)
  assert.equal(fs.readFileSync(path.join(body.run, 'inbox', reportFile), 'utf8'), BODY)
})

test('clause 2j: the orchestrator\'s two sends and wake each append one relay line, to a from orchestrator, a send\'s naming its held file and the wake\'s the held folder ending /; a lane\'s send appends none, its message still held (D102, D194)', async () => {
  const relay = fixture({ status: 'working' })
  for (const t of ['one', 'two']) await sender(relay, ['send', 'a', t], { env: { DCTR_RUN: undefined } })
  await sender(relay, ['send', 'a', 'from a lane'], { env: { DCTR_ROLE: 'b', DCTR_CALLER: 'b' } })
  await sender(relay, ['wake', 'a'], { env: { DCTR_RUN: undefined } })
  const real = (p) => { try { return fs.realpathSync(p) } catch { return path.resolve(p) } }
  const rl = relays(relay), refAbs = (e) => real(path.resolve(relay.run, e.ref))
  assert.equal(rl.length, 3, JSON.stringify(rl))
  for (const e of rl) { assert.equal(e.to, 'a'); assert.equal(e.from, 'orchestrator') }
  assert.deepEqual(rl.slice(0, 2).map(refAbs), held(relay).slice(0, 2).map(real))
  assert.equal(refAbs(rl[2]), real(path.join(relay.run, 'held/a')))
  assert.ok(rl[2].ref.endsWith('/'), rl[2].ref)
  assert.equal(held(relay).length, 3)
})

test('clause 2k: wake on a warned session whose handoff landed after the warning and that started no turn since: exit 0, /clear, the resume line and the nudge, in order, each after a ready read (D104)', async () => {
  const r = await sender(handedFx, ['wake', 'a'])
  let last = null; const early = []
  for (const e of shimLog(handedFx)) { if (e.argv[1] === 'get') last = e.status; if (e.typed) { if (last !== 'idle') early.push(e.typed.text); last = null } }
  assert.equal(r.code, 0, show(handedFx, r))
  assert.deepEqual(typed(handedFx), THREE)
  assert.deepEqual(early, [])
})

test('clause 2k2: wake on a warned session whose handoff landed after the warning and whose transcript holds after it only a meta user entry: exit 0, /clear, the resume line and the nudge, in order', async () => {
  const metaFx = fixture({ laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { busyAfterType: 2, clearSession: 'S-next' } })
  const meta = { type: 'user', isMeta: true, timestamp: ts(H + 1000), message: { role: 'user', content: 'Caveat: local command' } }
  handed(metaFx, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: [asst(H - 120000), meta] })
  const r = await sender(metaFx, ['wake', 'a'])
  assert.equal(r.code, 0, show(metaFx, r))
  assert.deepEqual(typed(metaFx), THREE)
})

const BAD_NAMES = ['a/b', 'a.b']
test('clause 2a3: send a/b, send a.b, wake a/b and wake a.b, and report from DCTR_ROLE a/b and a.b: each exits 1, and nothing is held, nothing written to the inbox and nothing typed', async () => {
  for (const name of rows(BAD_NAMES)) {
    const fx = fixture()
    const runs = [await sender(fx, ['send', name, 'hi']), await sender(fx, ['wake', name]), await sender(fx, ['report', 'report', 'hi'], { env: { DCTR_ROLE: name } })]
    assert.deepEqual(runs.map((r) => r.code), [1, 1, 1], `${name}: ${show(fx, runs[0])}`)
    assert.equal(fs.existsSync(path.join(fx.run, 'held')), false, name)
    assert.equal(fs.existsSync(path.join(fx.run, 'inbox')), false, name)
    assert.deepEqual(typed(fx), [], name)
  }
})

test('clause 2f2: send and wake to a pane whose reading names an empty session: each exits 0, the send holds its message, and nothing is typed', async () => {
  const fx = fixture({ session: '' })
  const runs = [await sender(fx, ['send', 'a', 'hi']), await sender(fx, ['wake', 'a'])]
  assert.deepEqual(runs.map((r) => r.code), [0, 0], show(fx, runs[0]))
  assert.equal(held(fx).length, 1)
  assert.deepEqual(typed(fx), [])
})

test('clause 2l: wake types no /clear when the handoff predates the warning, the warning names another session, an R16 line follows it, the session started a turn since the handoff, its transcript is damaged, or no restore file names it: exit 0, the nudge alone where the warning names another session, nothing where it names the pane\'s, and a woke line printed only where the nudge was typed (D103, E15-D277)', async () => {
  for (const [label, fx] of rows(unhandedFx)) {
    const r = await sender(fx, ['wake', 'a'])
    // Only the row whose warning names another session is nudged; every other row's session is warned, so nothing is typed (E15-D277).
    const want = label === 'warned S1, the pane on S2' ? nudged() : []
    assert.equal(r.code, 0, `${label}: ${show(fx, r)}`)
    assert.deepEqual(typed(fx), want, label)
    // A woke line only where the nudge was typed: the orchestrator reads it as the role woken.
    assert.equal(WOKE.test(r.out), want.length > 0, `${label}: ${r.out}`)
  }
})

test('clause 2m: two sends started at once: both exit 0 and both messages kept (D7)', async () => {
  const burst = fixture({ status: 'working' })
  const [b1, b2] = await Promise.all([sender(burst, ['send', 'a', 'first']), sender(burst, ['send', 'a', 'second'])])
  assert.equal(b1.code, 0, show(burst, b1))
  assert.equal(b2.code, 0, show(burst, b2))
  assert.deepEqual(held(burst).map((f) => fs.readFileSync(f, 'utf8')).sort(), ['first', 'second'])
})

const MALFORMED = [[], ['send', 'a'], ['send', '../x', 'y'], ['wake'], ['nope', 'a']]
test('clause 2n: a malformed call (no subcommand, no text, a role that is not a name, no role, an unknown subcommand) exits non-zero and writes and types nothing', async () => {
  const usage = fixture()
  const uBad = await Promise.all(rows(MALFORMED).map((a) => sender(usage, a)))
  for (const [i, r] of uBad.entries()) assert.notEqual(r.code, 0, JSON.stringify(MALFORMED[i]))
  assert.equal(fs.existsSync(path.join(usage.run, 'held')), false)
  assert.equal(shimLog(usage).length, 0)
})

let seed
test('clause 2o: wake on a pane that never reads ready: nothing typed, it gives up by itself between 9.5 s and 10.8 s, and held/a/ is as it was (D196)', async () => {
  seed = path.join(slow.run, 'held/a/20261108T090000000Z.1.md'); write(seed, 'seeded\n')
  const r = await sender(slow, ['wake', 'a'])
  assert.notEqual(r.code, null)
  assert.ok(r.took >= 9500, `${r.took} ms`)
  assert.ok(r.took <= 10800, `${r.took} ms`)
  assert.equal(typed(slow).length, 0, show(slow, r))
  assert.deepEqual(held(slow), [seed])
  assert.equal(fs.readFileSync(seed, 'utf8'), 'seeded\n')
})

test('clause 2p: a wake reads again before each line: the pane reporting another session, an R16 line following the warning, or a turn started while it waits for a ready reading stops it typing; with nothing changed it types all its lines; each exits 0 and leaves held/a/ empty (SS4)', async () => {
  for (const [label, fx, want] of rows(duringFx)) {
    const r = await sender(fx, ['wake', 'a'])
    assert.equal(r.code, 0, `${label}: ${show(fx, r)}`)
    assert.deepEqual(typed(fx), want, label)
    assert.equal(held(fx).length, 0, label)
  }
})

test('clause 2q: a wake whose shim takes 6 s over every pane read exits 0 no sooner than 9.5 s and by 10.8 s, typing nothing, its reads bounded by the time left (SS5)', async () => {
  const r = await sender(slowShim, ['wake', 'a'])
  assert.equal(r.code, 0, show(slowShim, r))
  assert.ok(r.took >= 9500, `${r.took} ms`)
  assert.ok(r.took <= 10800, `${r.took} ms`)
  assert.equal(typed(slowShim).length, 0)
})

test('clause 2r: a handed-off pane busy until 8 s after the test sets it, just before spawning the sender, and for 3 s after each typed line: exit 0, the wake types /clear, the resume line and the nudge, each wait with its own give-up (SS-1(c))', async () => {
  // The pane reads working for 8 s, then ready; after each typed line it reads working for 3 s more. A wake whose waits
  // share one window from its start types /clear and gives up before the resume line.
  const late = fixture({ laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { busyAfterTypeMs: 3000, clearSession: 'S-next' } })
  handed(late, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
  setShim(late, { panes: { [PANE]: { status: 'idle', session: 'S', busy: 0, busyUntil: Date.now() + 8000 } } })
  const r = await sender(late, ['wake', 'a'])
  assert.equal(r.code, 0, `${r.took} ms; ${show(late, r)}`)
  assert.deepEqual(typed(late), THREE, `${r.took} ms`)
})

test('clause 2t: a wake on a handed-off pane whose git shim takes 15 s over every call exits 0 by 10.8 s and types no /clear, its git calls bounded by the time left (SC3)', async () => {
  const r = await sender(slowGit, ['wake', 'a'], { env: { PATH: `${slowGit.bin}:${slowGitBin}:${process.env.PATH}` } })
  assert.equal(r.code, 0, show(slowGit, r))
  assert.ok(r.took <= 10800, `${r.took} ms`)
  assert.equal(typed(slowGit).includes(`${PANE}|/clear`), false)
})

test('clause 2u: handoffLanded given 1 s on that slow git: false within 2 s, a git call that times out never reading as landed (SC3)', () => {
  const wasPath = process.env.PATH; process.env.PATH = `${slowGitBin}:${wasPath}`
  const t0 = Date.now(); let landed
  try { landed = at(slowGit, () => handoffLanded({ handoffPath: slowGit.handoff, memoryPath: memory(slowGit), warnedAt: H - 60000, timeoutMs: 1000 })) } finally { process.env.PATH = wasPath }
  const took = Date.now() - t0
  assert.equal(landed, false)
  assert.ok(took < 2000, `${took} ms`)
})

test('clause 2v: a pane that reads ready only 9.3 s after the test sets it, just before spawning the sender, each typing call taking 1 s to return: exit 0, the wake still types /clear, the resume line and the nudge, a decided line typed with the default bound of herdr( (SR2)', async () => {
  // The pane reads ready only near the first window's end, and each typing call takes 1 s to return after the line is
  // delivered. A typing call bounded by the window's last few hundred ms fails after /clear is delivered.
  const nearEnd = fixture({ laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { busyAfterType: 2, clearSession: 'S-next', runDelayMs: 1000 } })
  handed(nearEnd, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
  setShim(nearEnd, { panes: { [PANE]: { status: 'idle', session: 'S', busy: 0, busyUntil: Date.now() + 9300 } } })
  const r = await sender(nearEnd, ['wake', 'a'])
  assert.equal(r.code, 0, `${r.took} ms; ${show(nearEnd, r)}`)
  assert.deepEqual(typed(nearEnd), THREE, `${r.took} ms`)
})

// ---------------------------------------------------------------- clause 2w: every read handedOff makes

// The class check: every read handedOff makes, each absent, empty, unreadable or timed out where that applies, on a
// handed-off lane whose handoff is tracked and committed (so every git call runs). No row may type /clear; the
// healthy control row, through the same git shim, does.
const MODE_GIT = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), cp = require('child_process')
let m = {}; try { m = JSON.parse(fs.readFileSync(path.join(__dirname, 'mode.json'), 'utf8')) } catch {}
// A row names its git call by arguments that call alone carries, found as one contiguous run anywhere in argv.
const a = process.argv.slice(2), k = m.args || []
if (k.length && a.some((_, i) => k.every((x, j) => a[i + j] === x))) {
  if (m.mode === 'fail') { process.stderr.write('fatal: unable to read: Input/output error\\n'); process.exit(128) }
  if (m.mode === 'empty') process.exit(0)
  if (m.mode === 'boundary' && !process.env.GIT_DISCOVERY_ACROSS_FILESYSTEM) { process.stderr.write('fatal: not a git repository (or any parent up to mount point /)\\nStopping at filesystem boundary (GIT_DISCOVERY_ACROSS_FILESYSTEM not set).\\n'); process.exit(128) }
  if (m.mode === 'ceiling' && process.env.GIT_CEILING_DIRECTORIES) { process.stderr.write('fatal: not a git repository (or any of the parent directories): .git\\n'); process.exit(128) }
  if (m.mode === 'slow') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15000)
}
const r = cp.spawnSync(${JSON.stringify(realGit)}, a, { stdio: 'inherit' })
process.exit(r.status ?? 1)
`
const nodeBin = path.join(tmp, 'nodebin'); fs.mkdirSync(nodeBin, { recursive: true }); fs.symlinkSync(process.execPath, path.join(nodeBin, 'node'))
function classFx() {
  const fx = fixture({ laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { busyAfterType: 2, clearSession: 'S-next' } })
  fs.writeFileSync(path.join(fx.lane, '.gitignore'), ''); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'handoff')
  handed(fx, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
  fx.gitBin = path.join(fx.dir, 'gitbin'); write(path.join(fx.gitBin, 'git'), MODE_GIT); fs.chmodSync(path.join(fx.gitBin, 'git'), 0o755)
  fx.path = `${fx.bin}:${fx.gitBin}:${process.env.PATH}`
  fx.restore = at(fx, () => restoreFile(PANE)); fx.transcript = path.join(fx.dir, 'transcript.jsonl'); fx.latch = at(fx, () => path.join(stateDir('S'), 'gauge.json'))
  return fx
}
// The lane's docs directory moved to a second repository, committed there, and committed in the lane as a link to it.
const docsLink = (fx) => {
  fx.repoB = path.join(fx.dir, 'repoB'); fs.mkdirSync(fx.repoB); fs.renameSync(path.join(fx.lane, 'docs'), path.join(fx.repoB, 'docs')); git(fx.repoB, 'init', '-q'); git(fx.repoB, 'add', '-A'); git(fx.repoB, 'commit', '-qm', 'docs')
  fs.symlinkSync(path.join(fx.repoB, 'docs'), path.join(fx.lane, 'docs')); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'link docs')
}
// The handoff moved to a directory outside every repository and committed in the lane as a link to it.
const outLink = (fx) => {
  fx.out = path.join(fx.dir, 'out'); fs.mkdirSync(fx.out); fs.renameSync(fx.handoff, path.join(fx.out, 'h.md')); fs.symlinkSync(path.join(fx.out, 'h.md'), fx.handoff)
  git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'link handoff')
}
// The handoff or memory file committed in the lane as a link to a link committed in repoB, which reaches f1.md
// committed in repoC beside f2.md; `retarget` points repoB's link at f2.md without a commit.
const chain = (fx, f, tag = '') => {
  fx.b = path.join(fx.dir, `repoB${tag}`); fx.c = path.join(fx.dir, `repoC${tag}`); fx.chained = f
  for (const d of [fx.b, fx.c]) { fs.mkdirSync(d); git(d, 'init', '-q') }
  fs.renameSync(f, path.join(fx.c, 'f1.md')); fs.copyFileSync(path.join(fx.c, 'f1.md'), path.join(fx.c, 'f2.md')); git(fx.c, 'add', '-A'); git(fx.c, 'commit', '-qm', 'files')
  fs.symlinkSync(`../repoC${tag}/f1.md`, path.join(fx.b, 'f.md')); git(fx.b, 'add', '-A'); git(fx.b, 'commit', '-qm', 'link')
  fs.symlinkSync(path.join(fx.b, 'f.md'), f); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'link')
}
const retarget = (fx) => { fs.rmSync(path.join(fx.b, 'f.md')); fs.symlinkSync(`../${path.basename(fx.c)}/f2.md`, path.join(fx.b, 'f.md')) }
const gitMode = (call, mode) => (fx) => write(path.join(fx.gitBin, 'mode.json'), JSON.stringify({ args: call.split(' '), mode }))
// Each git call handoffLanded makes, keyed by the arguments that name it, with the arguments a fixture proof runs the
// shim with to reach that call on the lane's handoff; handoffLanded's own calls name the file by its absolute path where
// they name one, and its status call also carries three -c settings.
const GITCALLS = {
  'rev-parse --show-toplevel': ['rev-parse', '--show-toplevel'], 'check-ignore -q': ['check-ignore', '-q', 'docs/handoffs/h.md'],
  'ls-files --error-unmatch': ['ls-files', '--error-unmatch', '--', 'docs/handoffs/h.md'], 'log -1 --format=%ct': ['log', '-1', '--format=%ct', '--', 'docs/handoffs/h.md'],
  'ls-files -v -z': ['ls-files', '-v', '-z', '--', 'docs/handoffs/h.md'], 'status --porcelain': ['status', '--porcelain', '--ignored=no', '--', 'docs/handoffs/h.md'],
}
// A core.fsmonitor hook that reports nothing changed since any token, so git's status trusts every entry it has marked valid.
const lyingMonitor = (fx, f) => {
  const hook = path.join(fx.dir, 'fsmonitor.sh'); write(hook, '#!/bin/sh\nprintf "tok\\0"\n'); fs.chmodSync(hook, 0o755)
  git(fx.lane, 'config', 'core.fsmonitor', hook); git(fx.lane, 'status', '--porcelain'); sleep(1100); git(fx.lane, 'status', '--porcelain')
  if (!f) return
  fs.appendFileSync(f, 'unlanded edit\n')
  // Proved here, before the sender runs, since a status with the monitor off clears the valid bit it would read: a plain
  // status is empty while the file differs from HEAD's blob under that bit, and a copy's status with the monitor off names it.
  const g = (cwd, ...a) => sp(realGit, ['-C', cwd, ...a], { encoding: 'utf8' }).stdout, rel = path.relative(fx.lane, f), copy = path.join(fx.dir, 'monitor-off')
  fs.cpSync(fx.lane, copy, { recursive: true, verbatimSymlinks: true })
  fx.monitorProof = [g(fx.lane, 'status', '--porcelain') === '', g(fx.lane, 'hash-object', '--', rel) !== g(fx.lane, 'rev-parse', `HEAD:${rel}`),
    g(fx.lane, 'ls-files', '-f', '--', rel) === `h ${rel}\n`, g(copy, '-c', 'core.fsmonitor=false', 'status', '--porcelain') === ` M ${rel}\n`]
}
// The committed handoff ends in a note, the index refreshed under the given repository config, then, with edit (the
// default), the note rewritten to text of the same size with the mtime set back to the same value, so only ctime and the
// sub-second stat fields move; without edit its content stays as committed.
const sameStat = (fx, config, edit = true) => {
  fs.appendFileSync(fx.handoff, 'note: AAAA\n'); git(fx.lane, 'commit', '-qam', 'note'); fs.utimesSync(fx.handoff, H / 1000, H / 1000)
  for (const [k, v] of config) git(fx.lane, 'config', k, v)
  sleep(1100); git(fx.lane, 'status', '--porcelain'); fx.mtimeNs = fs.statSync(fx.handoff, { bigint: true }).mtimeNs
  if (edit) { fs.writeFileSync(fx.handoff, fs.readFileSync(fx.handoff, 'utf8').replace('AAAA', 'BBBB')); fs.utimesSync(fx.handoff, H / 1000, H / 1000) }
}
const fileRows = (label, key) => [[`${label} absent`, (fx) => fs.rmSync(fx[key])], [`${label} empty`, (fx) => fs.writeFileSync(fx[key], '')], [`${label} unreadable`, (fx) => fs.chmodSync(fx[key], 0)]]
const CLASS = [
  ...fileRows('the restore file', 'restore'), ...fileRows('the transcript', 'transcript'), ...fileRows('the latch', 'latch'), ...fileRows('the record', 'record'),
  ['git absent', (fx) => { fx.path = `${fx.bin}:${nodeBin}` }],
  ...Object.keys(GITCALLS).flatMap((call) => [[`git ${call} fails`, gitMode(call, 'fail')], [`git ${call} times out`, gitMode(call, 'slow')]]),
  ['git rev-parse --show-toplevel prints nothing', gitMode('rev-parse --show-toplevel', 'empty')], ['git log -1 --format=%ct prints nothing', gitMode('log -1 --format=%ct', 'empty')],
  // A status that git's own repository config lets skip a modified file: a lying fsmonitor, or a stat check too coarse to see a same-size edit.
  ['a committed handoff modified under a core.fsmonitor hook that reports nothing changed', (fx) => lyingMonitor(fx, fx.handoff)],
  ['a memory file modified under a core.fsmonitor hook that reports nothing changed', (fx) => lyingMonitor(fx, memory(fx))],
  ['a committed handoff rewritten at the same size and mtime under the repository\'s own core.checkStat=minimal', (fx) => sameStat(fx, [['core.checkStat', 'minimal']])],
  ['a committed handoff rewritten at the same size and mtime under the repository\'s own core.trustctime=false', (fx) => sameStat(fx, [['core.trustctime', 'false']])],
  // Two git failures that print the no-repository phrase with a path after it, inside a real repository.
  ['GIT_DIR names nothing', (fx) => { fs.appendFileSync(fx.handoff, 'unlanded edit\n'); fx.env = { GIT_DIR: '/dev/null' } }],
  // A GIT_DIR (with its GIT_WORK_TREE) naming another repository whose commit carries the lane's unlanded handoff, which only the lane's own repo shows as unlanded.
  ['GIT_DIR names another repository', (fx) => {
    fs.appendFileSync(fx.handoff, 'unlanded edit\n'); fx.other = path.join(fx.dir, 'other')
    git(fx.dir, 'clone', '-q', fx.lane, fx.other); fs.copyFileSync(fx.handoff, path.join(fx.other, 'docs/handoffs/h.md')); git(fx.other, 'commit', '-qam', 'other')
    fx.env = { GIT_DIR: path.join(fx.other, '.git'), GIT_WORK_TREE: fx.lane }
  }],
  ['a gitfile names a removed gitdir', (fx) => {
    fx.gitdir = path.join(fx.dir, 'moved-gitdir'); fs.renameSync(path.join(fx.lane, '.git'), fx.gitdir)
    fs.writeFileSync(path.join(fx.lane, '.git'), `gitdir: ${fx.gitdir}\n`); fs.rmSync(fx.gitdir, { recursive: true })
  }],
  // A ceiling at the lane's root makes git print the whole no-repository message inside the lane's repository.
  ['GIT_CEILING_DIRECTORIES at the repository root', (fx) => { fs.appendFileSync(fx.handoff, 'unlanded edit\n'); fx.env = { GIT_CEILING_DIRECTORIES: fs.realpathSync(fx.lane) } }],
  ['a .git directory missing HEAD', (fx) => fs.rmSync(path.join(fx.lane, '.git', 'HEAD'))],
  // git passes over the lane's rejected .git to an enclosing repository where the handoff is committed and clean.
  ['a .git missing HEAD inside a repository holding the handoff clean', (fx) => {
    fs.rmSync(path.join(fx.lane, '.git', 'HEAD')); git(fx.dir, 'init', '-q'); git(fx.dir, 'add', '-A'); git(fx.dir, 'commit', '-qm', 'outer')
  }],
  // The lane has no .git of its own, and its docs directory is a link into the repository where the handoff is uncommitted.
  ['a handoff reached through a symlinked docs directory into a repository where it is uncommitted', (fx) => {
    fx.repo = path.join(fx.dir, 'repo'); fs.renameSync(fx.lane, fx.repo); fs.appendFileSync(path.join(fx.repo, 'docs/handoffs/h.md'), 'unlanded edit\n')
    fs.mkdirSync(fx.lane); fs.copyFileSync(path.join(fx.repo, 'SESSION_MEMORY.md'), path.join(fx.lane, 'SESSION_MEMORY.md')); fs.symlinkSync(path.join(fx.repo, 'docs'), path.join(fx.lane, 'docs'))
  }],
  // The lane path is a link to a subdirectory of a repository, with no .git in that subdirectory.
  ['a handoff reached through a symlinked lane path into a repository where it is uncommitted', (fx) => {
    fx.repo = path.join(fx.dir, 'repo'); fs.mkdirSync(fx.repo); fs.renameSync(fx.lane, path.join(fx.repo, 'lane')); fs.rmSync(path.join(fx.repo, 'lane/.git'), { recursive: true })
    git(fx.repo, 'init', '-q'); git(fx.repo, 'add', '-A'); git(fx.repo, 'commit', '-qm', 'repo'); fs.appendFileSync(path.join(fx.repo, 'lane/docs/handoffs/h.md'), 'unlanded edit\n')
    fs.symlinkSync(path.join(fx.repo, 'lane'), fx.lane)
  }],
  // An untracked handoff that only an inherited config entry's excludes file ignores.
  ['an inherited GIT_CONFIG_* excludesFile ignoring the untracked handoff', (fx) => {
    git(fx.lane, 'rm', '-q', '--cached', 'docs/handoffs/h.md'); git(fx.lane, 'commit', '-qm', 'untrack'); write(path.join(fx.dir, 'excludes'), 'docs/\n')
    fx.env = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.excludesFile', GIT_CONFIG_VALUE_0: path.join(fx.dir, 'excludes') }
  }],
  // The lane has no .git, and its handoff file is itself a link to a repository's copy, which has an uncommitted edit.
  ['a handoff file that is a link into a repository where it is uncommitted', (fx) => {
    fx.repo = path.join(fx.dir, 'repo'); git(fx.dir, 'clone', '-q', fx.lane, fx.repo); fs.appendFileSync(path.join(fx.repo, 'docs/handoffs/h.md'), 'unlanded edit\n')
    fs.rmSync(path.join(fx.lane, '.git'), { recursive: true }); fs.rmSync(fx.handoff); fs.symlinkSync(path.join(fx.repo, 'docs/handoffs/h.md'), fx.handoff)
  }],
  // The memory file a link to a tracked file in the handoff's repository, the link clean and the file it reaches modified.
  ['a memory file that is a link to a file modified in the handoff\'s repository', (fx) => {
    const m = path.join(fx.lane, 'SESSION_MEMORY.md'); fs.mkdirSync(path.join(fx.lane, 'docs/store')); fs.renameSync(m, path.join(fx.lane, 'docs/store/m.md')); fs.symlinkSync('docs/store/m.md', m)
    git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'link memory'); fs.appendFileSync(path.join(fx.lane, 'docs/store/m.md'), 'unlanded edit\n')
  }],
  // The lane is a repository whose handoff is a committed link to a file outside every repository, the lane's memory file then modified.
  ['a handoff committed as a link to a file outside every repository, the lane\'s memory file modified and uncommitted', (fx) => { outLink(fx); fs.appendFileSync(memory(fx), 'unlanded edit\n') }],
  // The same link retargeted to another file outside every repository and not committed.
  ['a handoff committed as a link to a file outside every repository, the link retargeted and uncommitted', (fx) => {
    outLink(fx); fs.copyFileSync(path.join(fx.out, 'h.md'), path.join(fx.out, 'h2.md')); fs.rmSync(fx.handoff); fs.symlinkSync(path.join(fx.out, 'h2.md'), fx.handoff)
  }],
  // The memory file a committed link to a file tracked in a second repository, modified there.
  ['a memory file that is a link to a file modified in a second repository', (fx) => {
    fx.repo2 = path.join(fx.dir, 'repo2'); fs.mkdirSync(fx.repo2); fs.renameSync(memory(fx), path.join(fx.repo2, 'm.md')); git(fx.repo2, 'init', '-q'); git(fx.repo2, 'add', '-A'); git(fx.repo2, 'commit', '-qm', 'memory')
    fs.symlinkSync(path.join(fx.repo2, 'm.md'), memory(fx)); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'link memory'); fs.appendFileSync(path.join(fx.repo2, 'm.md'), 'unlanded edit\n')
  }],
  // The lane's docs directory a committed link to a second repository, retargeted to a clean clone of it and not committed.
  ['a docs directory committed in the lane as a link to a second repository, retargeted and uncommitted', (fx) => {
    docsLink(fx); fx.repoC = path.join(fx.dir, 'repoC'); git(fx.dir, 'clone', '-q', fx.repoB, fx.repoC); fs.rmSync(path.join(fx.lane, 'docs')); fs.symlinkSync(path.join(fx.repoC, 'docs'), path.join(fx.lane, 'docs'))
  }],
  // An untracked handoff that only the user's ~/.gitconfig excludes file ignores, in a session whose git reads no global config.
  ['a ~/.gitconfig excludesFile ignoring the untracked handoff, the session under GIT_CONFIG_GLOBAL=/dev/null', (fx) => {
    git(fx.lane, 'rm', '-q', '--cached', 'docs/handoffs/h.md'); git(fx.lane, 'commit', '-qm', 'untrack'); fx.home = path.join(fx.dir, 'home')
    write(path.join(fx.home, 'ex'), 'docs/\n'); write(path.join(fx.home, '.gitconfig'), `[core]\n\texcludesFile = ${path.join(fx.home, 'ex')}\n`)
    fx.env = { HOME: fx.home, XDG_CONFIG_HOME: undefined, GIT_CONFIG_GLOBAL: '/dev/null' }
  }],
  // An untracked handoff that only the user's default excludes file, $XDG_CONFIG_HOME/git/ignore, ignores.
  ['the user\'s default git/ignore under XDG_CONFIG_HOME ignoring the untracked handoff', (fx) => {
    git(fx.lane, 'rm', '-q', '--cached', 'docs/handoffs/h.md'); git(fx.lane, 'commit', '-qm', 'untrack'); fx.home = path.join(fx.dir, 'home')
    write(path.join(fx.home, '.config/git/ignore'), 'docs/\n'); fx.env = { HOME: fx.home, XDG_CONFIG_HOME: path.join(fx.home, '.config') }
  }],
  ['a handoff reached through a chain of committed links whose middle link is retargeted and uncommitted', (fx) => { chain(fx, fx.handoff); retarget(fx) }],
  ['a memory file reached through a chain of committed links whose middle link is retargeted and uncommitted', (fx) => { chain(fx, memory(fx)); retarget(fx) }],
  // The handoff moved to a second repository and committed there; the lane's copy dropped in a commit and replaced by
  // an untracked, non-ignored link to it, which the lane's own status.showUntrackedFiles=no keeps out of a plain status.
  ['an untracked, non-ignored handoff link hidden by the repository\'s own status.showUntrackedFiles=no', (fx) => {
    fx.c = path.join(fx.dir, 'repoC'); fs.mkdirSync(fx.c); git(fx.c, 'init', '-q'); fs.renameSync(fx.handoff, path.join(fx.c, 'h.md')); git(fx.c, 'add', '-A'); git(fx.c, 'commit', '-qm', 'handoff')
    git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'drop handoff'); fs.symlinkSync(path.join(fx.c, 'h.md'), fx.handoff); git(fx.lane, 'config', 'status.showUntrackedFiles', 'no')
  }],
  // The memory file committed in the lane as a link to a file outside every repository, then retargeted to another one there.
  ['a memory file committed in the lane as a link to a file outside every repository, retargeted and uncommitted', (fx) => {
    fx.out = path.join(fx.dir, 'out'); fs.mkdirSync(fx.out); fs.renameSync(memory(fx), path.join(fx.out, 'm.md')); fs.copyFileSync(path.join(fx.out, 'm.md'), path.join(fx.out, 'm2.md'))
    fs.symlinkSync(path.join(fx.out, 'm.md'), memory(fx)); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'link memory'); fs.rmSync(memory(fx)); fs.symlinkSync(path.join(fx.out, 'm2.md'), memory(fx))
  }],
  // The committed handoff modified behind an index bit or a repository setting that keeps git's status from looking at it.
  ['a committed handoff marked assume-unchanged, then modified and uncommitted', (fx) => { git(fx.lane, 'update-index', '--assume-unchanged', 'docs/handoffs/h.md'); fs.appendFileSync(fx.handoff, 'unlanded edit\n') }],
  ['a committed handoff marked skip-worktree, then modified and uncommitted', (fx) => { git(fx.lane, 'update-index', '--skip-worktree', 'docs/handoffs/h.md'); fs.appendFileSync(fx.handoff, 'unlanded edit\n') }],
  ['the repository\'s own core.ignoreStat=true, the committed handoff then modified and uncommitted', (fx) => { git(fx.lane, 'config', 'core.ignoreStat', 'true'); git(fx.lane, 'update-index', '--really-refresh'); fs.appendFileSync(fx.handoff, 'unlanded edit\n') }],
  // The handoff a committed link to a file outside every repository, marked skip-worktree and retargeted without a commit.
  ['a handoff committed as a link marked skip-worktree, retargeted and uncommitted', (fx) => {
    outLink(fx); git(fx.lane, 'update-index', '--skip-worktree', 'docs/handoffs/h.md'); fs.copyFileSync(path.join(fx.out, 'h.md'), path.join(fx.out, 'h2.md')); fs.rmSync(fx.handoff); fs.symlinkSync(path.join(fx.out, 'h2.md'), fx.handoff)
  }],
  // The kickoff names an untracked link h?.md, which as a glob matches a tracked h1.md beside it, under the lane's own
  // status.showUntrackedFiles=no; the file it reaches is committed in a second repository.
  ['an untracked handoff link named h?.md beside a tracked h1.md, hidden by status.showUntrackedFiles=no', (fx) => {
    fx.c = path.join(fx.dir, 'repoC'); fs.mkdirSync(fx.c); git(fx.c, 'init', '-q'); fs.renameSync(fx.handoff, path.join(fx.c, 'h.md')); git(fx.c, 'add', '-A'); git(fx.c, 'commit', '-qm', 'handoff')
    write(path.join(fx.lane, 'docs/handoffs/h1.md'), 'tracked decoy\n'); fs.writeFileSync(memory(fx), kickoff('docs/handoffs/h?.md')); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'decoy')
    fx.handoff = path.join(fx.lane, 'docs/handoffs/h?.md'); fs.symlinkSync(path.join(fx.c, 'h.md'), fx.handoff); git(fx.lane, 'config', 'status.showUntrackedFiles', 'no')
  }],
  // The memory file a committed link to an untracked link named m?.md in a second repository, which as a glob matches
  // the tracked m1.md it reaches, under that repository's own status.showUntrackedFiles=no.
  ['a memory file committed as a link to an untracked link named m?.md that reaches a tracked m1.md, hidden by status.showUntrackedFiles=no', (fx) => {
    fx.c = path.join(fx.dir, 'repoC'); fs.mkdirSync(fx.c); git(fx.c, 'init', '-q'); fs.renameSync(memory(fx), path.join(fx.c, 'm1.md')); git(fx.c, 'add', '-A'); git(fx.c, 'commit', '-qm', 'memory')
    fs.symlinkSync('m1.md', path.join(fx.c, 'm?.md')); git(fx.c, 'config', 'status.showUntrackedFiles', 'no'); fs.symlinkSync(path.join(fx.c, 'm?.md'), memory(fx)); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'link memory')
  }],
  // A committed .gitattributes setting ident on the handoff, committed with $Id$, then marked assume-unchanged and its
  // $Id line rewritten to text the ident filter collapses back to $Id$.
  ['a committed handoff under an ident attribute, marked assume-unchanged, its $Id line rewritten', (fx) => {
    write(path.join(fx.lane, '.gitattributes'), 'docs/handoffs/*.md ident\n'); fs.appendFileSync(fx.handoff, '$Id$\n'); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'ident')
    git(fx.lane, 'update-index', '--assume-unchanged', 'docs/handoffs/h.md'); fs.writeFileSync(fx.handoff, fs.readFileSync(fx.handoff, 'utf8').replace('$Id$', '$Id: unlanded arbitrary text $'))
  }],
  // The committed handoff file, whose content is the path of a file outside every repository, marked assume-unchanged
  // and swapped for a link to that path, so the link's target reads as the file's bytes.
  ['a committed handoff file marked assume-unchanged, swapped for a link to a file outside every repository', (fx) => {
    fx.out = path.join(fx.dir, 'out'); fs.mkdirSync(fx.out); const target = path.join(fx.out, 'h.md'); fs.copyFileSync(fx.handoff, target)
    fs.writeFileSync(fx.handoff, target); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'path handoff')
    git(fx.lane, 'update-index', '--assume-unchanged', 'docs/handoffs/h.md'); fs.rmSync(fx.handoff); fs.symlinkSync(target, fx.handoff)
  }],
  // The handoff committed as a link whose target string is the handoff's own text, marked skip-worktree and swapped
  // for a file holding that text, so the file's bytes read as the link's.
  ['a handoff committed as a link whose target is its own text, marked skip-worktree, swapped for a file holding that text', (fx) => {
    const body = fs.readFileSync(fx.handoff, 'utf8'); fs.rmSync(fx.handoff); fs.symlinkSync(body, fx.handoff); git(fx.lane, 'add', '-A'); git(fx.lane, 'commit', '-qm', 'link handoff')
    git(fx.lane, 'update-index', '--skip-worktree', 'docs/handoffs/h.md'); fs.rmSync(fx.handoff); fs.writeFileSync(fx.handoff, body)
  }],
]
const classFxs = CLASS.map(([label, prep]) => { const fx = classFx(); prep(fx); return [label, fx] })
const controlFx = classFx()
// A lane with no .git on the path from it upward: the handoff file is its landing, whatever git says there, a stop at a
// filesystem boundary included.
const noRepoFx = classFx(); fs.rmSync(path.join(noRepoFx.lane, '.git'), { recursive: true, force: true })
// The control again, its git stopping at a filesystem boundary unless told to cross one.
const boundaryFx = classFx(); gitMode('rev-parse', 'boundary')(boundaryFx)
// The control again, its lane path a link to a subdirectory of the repository holding the handoff committed and clean.
const linkedFx = classFx(); linkedFx.repo = path.join(linkedFx.dir, 'repo'); fs.mkdirSync(linkedFx.repo); fs.renameSync(linkedFx.lane, path.join(linkedFx.repo, 'lane'))
fs.rmSync(path.join(linkedFx.repo, 'lane/.git'), { recursive: true }); git(linkedFx.repo, 'init', '-q'); git(linkedFx.repo, 'add', '-A'); git(linkedFx.repo, 'commit', '-qm', 'repo')
fs.symlinkSync(path.join(linkedFx.repo, 'lane'), linkedFx.lane)
// The control again under an inherited ceiling at its repository root, which git must not see. git run at the
// toplevel finds .git before any ceiling applies, so its shim stops at the ceiling wherever it runs, as git does below it.
const ceilingFx = classFx(); ceilingFx.env = { GIT_CEILING_DIRECTORIES: fs.realpathSync(ceilingFx.lane) }; gitMode('rev-parse', 'ceiling')(ceilingFx)
// The repository's own .gitignore ignoring docs/handoffs/, the handoff untracked: the ignore is the landing.
const repoIgnoreFx = classFx(); fs.writeFileSync(path.join(repoIgnoreFx.lane, '.gitignore'), 'docs/handoffs/\n')
git(repoIgnoreFx.lane, 'rm', '-q', '--cached', 'docs/handoffs/h.md'); git(repoIgnoreFx.lane, 'add', '-A'); git(repoIgnoreFx.lane, 'commit', '-qm', 'ignore handoffs')
// The handoff file a link to a committed file in the same repository as the memory file, both committed.
const fileLinkFx = classFx(); fs.mkdirSync(path.join(fileLinkFx.lane, 'docs/store')); fs.renameSync(fileLinkFx.handoff, path.join(fileLinkFx.lane, 'docs/store/h.md'))
fs.symlinkSync('../store/h.md', fileLinkFx.handoff); git(fileLinkFx.lane, 'add', '-A'); git(fileLinkFx.lane, 'commit', '-qm', 'link handoff')
// The control again with its handoff a committed link to a file outside every repository, everything clean.
const outLinkFx = classFx(); outLink(outLinkFx)
// The control again with its memory file a committed link to a file outside every repository, everything clean.
const memOutFx = classFx(); memOutFx.out = path.join(memOutFx.dir, 'out'); fs.mkdirSync(memOutFx.out); fs.renameSync(memory(memOutFx), path.join(memOutFx.out, 'm.md'))
fs.symlinkSync(path.join(memOutFx.out, 'm.md'), memory(memOutFx)); git(memOutFx.lane, 'add', '-A'); git(memOutFx.lane, 'commit', '-qm', 'link memory')
// The control again with its docs directory a committed link to a second repository, everything clean.
const docsLinkFx = classFx(); docsLink(docsLinkFx)
// The control again with both its handoff and its memory file reached through a chain of committed links, everything clean.
const chainFx = classFx(); chain(chainFx, memory(chainFx), 'm'); chainFx.mb = chainFx.b; chainFx.mc = chainFx.c; chain(chainFx, chainFx.handoff)
// The control again with its tracked memory file marked skip-worktree and modified, as a lane's create leaves it.
const memSkipFx = classFx(); git(memSkipFx.lane, 'update-index', '--skip-worktree', 'SESSION_MEMORY.md'); fs.appendFileSync(memory(memSkipFx), 'lane memory edit\n')
// The control again under the lying fsmonitor hook, and again under core.checkStat=minimal with core.trustctime=false, nothing modified.
const monitorFx = classFx(); lyingMonitor(monitorFx)
const statFx = classFx(); sameStat(statFx, [['core.checkStat', 'minimal'], ['core.trustctime', 'false']], false)
const CLEARS = ['control', 'no git repository', 'the control, git stopping at a filesystem boundary unless told to cross one', 'the control under GIT_CEILING_DIRECTORIES at its root', 'the control reached through a symlinked lane path',
  'the repository\'s own .gitignore ignoring docs/handoffs/, the handoff untracked', 'the control with its handoff file a link to a committed file in the same repository',
  'the control with its handoff a committed link to a file outside every repository', 'the control with its memory file a committed link to a file outside every repository',
  'the control with its docs directory a committed link to a second repository', 'the control with its handoff and its memory file each reached through a chain of committed links',
  'the control with its tracked memory file marked skip-worktree and modified, the handoff committed and clean',
  'the control under a core.fsmonitor hook that reports nothing changed, nothing modified', 'the control under the repository\'s own core.checkStat=minimal and core.trustctime=false, nothing modified']
const CONTROLS = [controlFx, noRepoFx, boundaryFx, ceilingFx, linkedFx, repoIgnoreFx, fileLinkFx, outLinkFx, memOutFx, docsLinkFx, chainFx, memSkipFx, monitorFx, statFx]
// An existing memory file, a committed link to a file in the lane, whose real path cannot be read once its directory is
// closed: landed while the target is clean and readable, and not landed once it is modified and its directory closed,
// since the link alone then reads clean. Asked of handoffLanded itself, because the sender's kickoff read fails first.
const memAccFx = classFx(), memAccStore = path.join(memAccFx.lane, 'store'), memAccOf = () => handoffLanded({ handoffPath: memAccFx.handoff, memoryPath: memory(memAccFx), warnedAt: latchOf(memAccFx, 'S') })
fs.mkdirSync(memAccStore); fs.renameSync(memory(memAccFx), path.join(memAccStore, 'm.md')); fs.symlinkSync('store/m.md', memory(memAccFx)); git(memAccFx.lane, 'add', '-A'); git(memAccFx.lane, 'commit', '-qm', 'link memory')
// The same link left pointing at a file that does not exist: its real path cannot be read while the link reads clean.
const memGoneFx = classFx(); fs.rmSync(memory(memGoneFx)); fs.symlinkSync('store/gone.md', memory(memGoneFx)); git(memGoneFx.lane, 'add', '-A'); git(memGoneFx.lane, 'commit', '-qm', 'dangling memory link')
const memAccSt = (p) => sp(realGit, ['-C', memAccFx.lane, 'status', '--porcelain', '--', p], { encoding: 'utf8' }).stdout
const memAccProof = {}

test('clause 2w: each wake exits 0, and the restore file, transcript, latch and record each absent, empty or unreadable, git absent, each git call handoffLanded makes (rev-parse, check-ignore, ls-files --error-unmatch, log, ls-files -v and status) failing or timed out, rev-parse and log printing nothing, a committed handoff or the memory file modified under a core.fsmonitor hook that reports nothing changed, a committed handoff rewritten at the same size and mtime under the repository\'s own core.checkStat=minimal or core.trustctime=false, an inherited GIT_DIR naming nothing or another repository or GIT_CEILING_DIRECTORIES at the repository root, a gitfile naming a removed gitdir, and a .git directory missing HEAD, alone or inside a repository holding the handoff clean, a handoff reached through a symlinked docs directory or lane path into a repository where it is uncommitted, an inherited GIT_CONFIG_* excludes file, a ~/.gitconfig one under a session GIT_CONFIG_GLOBAL=/dev/null, or the user\'s default git/ignore ignoring the untracked handoff, a handoff file that is a link into a repository where it is uncommitted, a memory file that is a link to a file modified in the handoff\'s repository or in a second repository, and a handoff committed in the lane as a link to a file outside every repository with the lane\'s memory file modified or the link retargeted, uncommitted, or a docs directory committed in the lane as a link to a second repository and retargeted, uncommitted, a handoff or memory file reached through a chain of committed links whose middle link is retargeted and uncommitted, an untracked, non-ignored handoff link hidden by the repository\'s own status.showUntrackedFiles=no, and a memory file committed as a link to a file outside every repository and retargeted, uncommitted: no /clear typed, and handoffLanded false on an existing memory link whose real path cannot be read, its directory closed or its target missing; the healthy control, under a ceiling at its root behind a git that stops at one, behind a git that stops at a filesystem boundary unless told to cross one, reached through a symlinked lane path, with its handoff file a link to a committed file in the same repository, with its handoff or its memory file a committed link to a file outside every repository, or with its docs directory a committed link to a second repository, or with its handoff and memory file each reached through a chain of committed links, the repository\'s own .gitignore ignoring docs/handoffs/ with the handoff untracked, under a core.fsmonitor hook that reports nothing changed, under the repository\'s own core.checkStat=minimal and core.trustctime=false, and a lane with no .git above it, clear (SR1, SR3, SR4, SR5, SR6, SR7, SR8, SR9, SR10, SR11, SR12, SR13, B1)', async () => {
  rows(Object.keys(GITCALLS)); rows(CLASS); assert.equal(CONTROLS.length, CLEARS.length)
  const wake2w = ([label, fx]) => sender(fx, ['wake', 'a'], { env: { PATH: fx.path, ...fx.env } }).then((r) => [label, fx, r])
  // The controls run after the defect fixtures and at most one per CPU this process may use: each must finish its git
  // calls inside the wake's fixed 10 s give-up, which every defect fixture's sender running at once leaves no room for on a small runner.
  const classRuns = [...await Promise.all(classFxs.map(wake2w)), ...await mapPool(CONTROLS.map((fx, i) => [CLEARS[i], fx]), os.availableParallelism(), wake2w)]
  const memGone = handoffLanded({ handoffPath: memGoneFx.handoff, memoryPath: memory(memGoneFx), warnedAt: latchOf(memGoneFx, 'S') })
  const memAccClean = memAccOf(); fs.appendFileSync(path.join(memAccStore, 'm.md'), 'unlanded edit\n')
  Object.assign(memAccProof, { linkClean: memAccSt('SESSION_MEMORY.md') === '', targetModified: / M store\/m\.md/.test(memAccSt('store/m.md')) })
  let memAccDenied
  fs.chmodSync(memAccStore, 0)
  try {
    memAccDenied = memAccOf()
    try { fs.lstatSync(memory(memAccFx)); fs.realpathSync.native(memory(memAccFx)); memAccProof.realpathFails = false } catch (e) { memAccProof.realpathFails = e.code === 'EACCES' && fs.lstatSync(memory(memAccFx)).isSymbolicLink() }
    memAccProof.linkCleanDenied = memAccSt('SESSION_MEMORY.md') === ''
  } finally { fs.chmodSync(memAccStore, 0o755) }
  for (const [label, fx, r] of classRuns) {
    assert.equal(r.code, 0, `${label}: ${show(fx, r)}`)
    assert.equal(typed(fx).includes(`${PANE}|/clear`), CLEARS.includes(label), `${label}: ${show(fx, r)}`)
  }
  assert.equal(memAccClean, true, 'memory link clean')
  assert.equal(memAccDenied, false, 'its directory closed')
  assert.equal(memGone, false, 'its target missing')
})

// ---------------------------------------------------------------- clause 2: the pending marker (E15-D254)

const pBusy = fixture({ status: 'working' })
test('clause 2y: a send that holds its message without a nudge exits 0, types nothing and writes <run>/pending/a/<the held file\'s name>, and nothing beside the message under held/a/; its twin, a send that found the pane idle and nudged, exits 0 and leaves no pending marker (E15-D254)', async () => {
  const rPBusy = await sender(pBusy, ['send', 'a', 'for a busy lane'])
  const pIdle = fixture()
  const rPIdle = await sender(pIdle, ['send', 'a', 'for an idle lane'])
  assert.equal(rPBusy.code, 0, show(pBusy, rPBusy))
  assert.equal(typed(pBusy).length, 0)
  assert.equal(held(pBusy).length, 1)
  assert.deepEqual(pendingOf(pBusy), [path.basename(held(pBusy)[0])])
  assert.equal(rPIdle.code, 0, show(pIdle, rPIdle))
  assert.deepEqual(typed(pIdle), nudged())
  assert.deepEqual(pendingOf(pIdle), [])
})

test('clause 2y2: the nudge of a later wake on that busy fixture, now idle, removes its pending marker; a send whose nudge fails leaves its marker beside the one an earlier unnudged send left, one for each of the two held files, and the next send whose nudge is typed removes them; each exits 0 (E15-D254)', async () => {
  setShim(pBusy, { panes: { [PANE]: { status: 'idle', session: 'S', busy: 0 } } })
  const rPWake = await sender(pBusy, ['wake', 'a'])
  const pFail = fixture({ status: 'working' })
  await sender(pFail, ['send', 'a', 'one'])
  setShim(pFail, { panes: { [PANE]: { status: 'idle', session: 'S', busy: 0, typeFail: true } } })
  const rPFail = await sender(pFail, ['send', 'a', 'two'])
  const pAfterFail = pendingOf(pFail), pHeldAfterFail = held(pFail).map((f) => path.basename(f))
  setShim(pFail, { panes: { [PANE]: { status: 'idle', session: 'S', busy: 0 } } })
  const rPOk = await sender(pFail, ['send', 'a', 'three'])
  assert.equal(rPWake.code, 0, show(pBusy, rPWake))
  assert.deepEqual(typed(pBusy), nudged())
  assert.deepEqual(pendingOf(pBusy), [])
  assert.equal(rPFail.code, 0, show(pFail, rPFail))
  assert.equal(pHeldAfterFail.length, 2)
  assert.deepEqual(pAfterFail, pHeldAfterFail)
  assert.equal(rPOk.code, 0, show(pFail, rPOk))
  assert.equal(typed(pFail).at(-1), nudged()[0])
  assert.deepEqual(pendingOf(pFail), [])
})

test('clause 2y3: a marker the typing shim writes after this send listed its markers, while its nudge is typed, as a later send would, survives that nudge, and this send\'s own marker does not; exit 0, the nudge typed once, one held file (E15-D254)', async () => {
  // A second send's marker written while the first send's nudge is being typed: the shim writes it on that typing call,
  // after the first send listed its markers.
  const pRace = fixture()
  setShim(pRace, { onType: { text: NUDGE, file: path.join(pRace.run, 'pending', 'a', 'B.md'), line: '' } })
  const r = await sender(pRace, ['send', 'a', 'first'])
  assert.equal(r.code, 0, show(pRace, r))
  assert.deepEqual(typed(pRace), nudged())
  assert.equal(held(pRace).length, 1)
  assert.deepEqual(pendingOf(pRace), ['B.md'])
})

// ---------------------------------------------------------------- clause 2: wake-all (E15 Recovery)

const L = (i) => `2026-11-09T04:00:0${i}.000Z`
const WAKE_ENV = { DCTR_WAKEALL_RETRY_MS: '100', DCTR_WAKEALL_WINDOW_MS: '600' }
/** A run with one pane per role: `a` is fixture()'s git lane at PANE, `orchestrator` its own checkout fx.own (marked by its .git directory) at w0:p0, any
 *  other role a lane directory of its own at w2:p<n>, each with a kickoff chain to an Open record. `limits` and `events`
 *  are written as given; <run>/tmpdir names the fixture's TMPDIR. */
function wakeFx(roles, { limits = [], events = [], shim = {} } = {}) {
  const fx = fixture({ shim }), lines = [], panes = {}
  fx.pane = {}
  let i = 1
  for (const [r, p] of Object.entries(roles)) {
    let pane = PANE, wt = fx.lane
    if (r === 'orchestrator') { pane = 'w0:p0'; wt = fx.own } else if (r !== 'a') {
      pane = `w2:p${++i}`; wt = path.join(fx.dir, `lane-${r}`)
      write(path.join(wt, 'SESSION_MEMORY.md'), kickoff('docs/handoffs/h.md'))
      write(path.join(wt, 'docs/handoffs/h.md'), `record: docs/records/${r}.md\n`)
      write(path.join(wt, 'docs/records', `${r}.md`), '- State: Open\n')
    }
    fx.pane[r] = pane
    panes[pane] = { status: 'idle', session: `S-${r}`, busy: 0, ...p }
    lines.push(`2026-11-08T09:00:00Z orchestrator create ${r} ${pane} ${wt} cd ${wt} && env DCTR_ROLE=${r} claude`)
  }
  write(path.join(fx.run, 'lane.log'), lines.join('\n') + '\n')
  write(path.join(fx.run, 'tmpdir'), fx.T)
  write(path.join(fx.run, 'limits.log'), limits.map((l) => l + '\n').join(''))
  write(path.join(fx.run, 'events.log'), events.map((l) => l + '\n').join(''))
  setShim(fx, { panes })
  return fx
}
/** wake-all as a shell runs it: `clean` under env -i with PATH and HOME alone, before WAKE_ENV and env are added; otherwise with an orchestrator's
 *  environment whose TMPDIR is not the run's. Killed with SIGKILL past 60 s; a kill resolves with code null and killed true, a failed spawn rejects. */
function wakeAll(fx, { env = {}, clean = false } = {}) {
  const e = clean ? { PATH: `${fx.bin}:${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: fx.dir } : Object.fromEntries(Object.entries(process.env).filter(([k]) => !SCRUB.test(k)))
  if (!clean) Object.assign(e, { PATH: `${fx.bin}:${process.env.PATH}`, TMPDIR: path.join(fx.dir, 'elsewhere'), DCTR_ROLE: 'orchestrator', DCTR_CALLER: 'orchestrator' })
  Object.assign(e, WAKE_ENV, env)
  return new Promise((resolve, reject) => {
    const t0 = Date.now(), c = spawn(process.execPath, [SEND, 'wake-all', fx.run], { cwd: fx.dir, env: e, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = '', killed = false
    c.on('error', reject)
    c.stdout.on('data', (d) => { out += d }); c.stderr.on('data', (d) => { err += d })
    const kill = setTimeout(() => { killed = true; c.kill('SIGKILL') }, 60000)
    c.on('close', (code, signal) => {
      clearTimeout(kill)
      resolve({ code, killed: killed && signal === 'SIGKILL', out, err: err.trim(), pid: c.pid, took: Date.now() - t0, words: out.split('\n').map((l) => /^dctr-send: wake-all (\S+) (\S+)$/.exec(l)).filter(Boolean).map((m) => `${m[1]} ${m[2]}`) })
    })
  })
}
const evLines = (fx) => (fs.readFileSync(path.join(fx.run, 'events.log'), 'utf8').split('\n').filter(Boolean))
const evWords = (fx) => evLines(fx).map((l) => l.split(' ').slice(1).join(' '))
const typedTo = (fx, r) => shimLog(fx).filter((e) => e.typed && e.typed.pane === fx.pane[r])
/** The lines wake-all types into role r before its wake (L12): /exit, then r's launch line with --resume and its session. */
const launchOf = (fx, r) => laneOf(fs.readFileSync(path.join(fx.run, 'lane.log'), 'utf8'), r).launch
const restarted = (fx, r, ...lines) => ['/exit', `${launchOf(fx, r)} --resume S-${r}`, ...lines]
const textsTo = (fx, r) => typedTo(fx, r).map((e) => e.typed.text)
const wshow = (fx, r) => JSON.stringify({ code: r?.code, out: r?.out, err: r?.err, events: evWords(fx), typed: typed(fx) })
const H2 = Date.now() - 600000

// E15-D15, D245: the selection.
const sel = wakeFx({ orchestrator: { status: 'done' }, a: {}, b: {}, c: {}, d: {}, e: {}, f: {}, g: {} }, {
  limits: [`${L(0)} orchestrator account 2026-11-09T12:00:00Z`, `${L(1)} a account 2026-11-09T12:00:00Z`, `${L(2)} b account 2026-11-09T12:00:00Z`,
    `${L(3)} c account 2026-11-09T12:00:00Z`, `${L(4)} c model -`, `${L(5)} e account 2026-11-09T12:00:00Z`, `${L(6)} e account 2026-11-09T12:00:00Z`,
    `${L(7)} f account 2026-11-09T12:00:00Z`, `${L(8)} g account 2026-11-09T12:00:00Z`, `${L(9)} g other server_error`, `2026-11-09T04:00:10.000Z h account 2026-11-09T12:00:00Z`],
  events: [`2026-11-09T05:00:00.000Z woken b ${L(2)}`, `2026-11-09T05:00:01.000Z woken e ${L(5)}`, `2026-11-09T05:00:02.000Z unwoken f ${L(7)}`],
})
const selEvents0 = fs.readFileSync(path.join(sel.run, 'events.log'), 'utf8')
setShim(sel, { listDir: at(sel, () => autoCycleDir()) })
let rSel
test('clause 2x: wake-all restarts and then wakes the orchestrator (done), a and e, whose latest limits.log line is account and unsettled, and types nothing to b (woken for it), c (a later model line), d (no line), f (unwoken for it), g (a later other line) or h (no create line); it prints orchestrator, a and e woken and exits 0 (E15-D15, D245)', async () => {
  rSel = await wakeAll(sel)
  const selTyped = ['orchestrator', 'a', 'b', 'c', 'd', 'e', 'f', 'g'].filter((r) => typedTo(sel, r).length)
  assert.deepEqual(selTyped, ['orchestrator', 'a', 'e'], wshow(sel, rSel))
  assert.equal(rSel.code, 0, wshow(sel, rSel))
  for (const r of ['orchestrator', 'a', 'e']) assert.deepEqual(textsTo(sel, r), restarted(sel, r, NUDGE), r)
  assert.deepEqual(rSel.words, ['orchestrator woken', 'a woken', 'e woken'])
})

// herdr-core wake-all of an orchestrator never cleared (E20-R51), beside clause 2x: coreFixture's fake plays t5, the
// orchestrator's terminal, whose session file names S-orch and which has no restore file. The test writes that session
// file where the real cycle hook would on the orchestrator's events, and plays the restart the fake cannot: while
// wake-all runs it rewrites the fake's hc get status, done until /exit is sent, then null (no agent, the session gone),
// then idle once the --resume line is sent; the session file is left naming S-orch, as a resumed session keeps its id.
// neverCleared builds that run with the session file under `cfg` (the fixture's CLAUDE_CONFIG_DIR by default), and
// writes <run>/configdir naming `configdir` and <run>/host naming `host` where each is given, as the lane watcher's start does.
function neverCleared({ cfg, configdir, host } = {}) {
  const fx = coreFixture({ state: 'done', session: null })
  const launch = `cd ${fx.own} && env DCTR_ROLE=orchestrator claude`
  write(path.join(fx.run, 'lane.log'), `2026-11-08T09:00:00Z orchestrator create orchestrator t5 ${fx.own} ${launch}\n`)
  write(path.join(fx.run, 'tmpdir'), fx.T)
  if (configdir) write(path.join(fx.run, 'configdir'), configdir)
  if (host) write(path.join(fx.run, 'host'), host)
  write(path.join(fx.run, 'limits.log'), `${L(0)} orchestrator account 2026-11-09T12:00:00Z\n`)
  write(path.join(fx.run, 'events.log'), '')
  const was = process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR = cfg ?? fx.coreEnv.CLAUDE_CONFIG_DIR
  try { fx.sessionFile = sessionFileOf('t5') } finally { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was }
  write(fx.sessionFile, 'S-orch\n')
  fx.launch = launch
  return fx
}
const coreOrch = neverCleared()
/** Sets the fake's hc get status to the Claude Code state `st`, or null for no agent, renamed into place. */
const setCoreStatus = (fx, st) => {
  const p = fx.coreEnv.DCTR_FAKE_STATE, j = JSON.parse(fs.readFileSync(p, 'utf8'))
  j.hcGet = { status: st === null ? null : { app: 'claude-code', state: st } }
  fs.writeFileSync(`${p}.t`, JSON.stringify(j)); fs.renameSync(`${p}.t`, p)
}
/** wake-all on a neverCleared run with `env`, playing the restart, and its result with `show`, the facts a failure prints. */
async function wakeNeverCleared(fx, env) {
  let now = 'done'
  const play = setInterval(() => {
    let sent = []
    try { sent = coreSent(fx) } catch { return }   // a line the fake is still appending
    const want = sent.some((l) => l.includes(' --resume ')) ? 'idle' : sent.includes('t5|/exit') ? null : 'done'
    if (want !== now) { now = want; setCoreStatus(fx, want) }
  }, 20)
  let r
  try { r = await wakeAll(fx, { env }) } finally { clearInterval(play) }
  r.show = JSON.stringify({ code: r.code, out: r.out, err: r.err, events: evWords(fx), sent: coreSent(fx) })
  return r
}
/** The answer the never-cleared tests assert: restarted, nudged, woken, exit 0, no herdr call. */
function assertRestarted(fx, r) {
  assert.deepEqual(coreSent(fx), ['t5|/exit', `t5|${fx.launch} --resume S-orch`, `t5|${NUDGE}`], r.show)
  assert.deepEqual(r.words, ['orchestrator woken'], r.show)
  assert.deepEqual(evWords(fx), [`intent orchestrator ${L(0)}`, `woken orchestrator ${L(0)}`], r.show)
  assert.equal(r.code, 0, r.show)
  assert.equal(shimLog(fx).length, 0, r.show)
}
test('herdr-core wake-all of a never-cleared orchestrator on t5, its session file naming S-orch and no restore file: it restarts it (/exit, then its launch line with --resume S-orch) and then nudges it, all by hc send t5; it prints orchestrator woken, logs intent then woken, exits 0 and calls no herdr (E20-R51)', async () => {
  assertRestarted(coreOrch, await wakeNeverCleared(coreOrch, coreOrch.coreEnv))
})
// r2-F1: the orchestrator's session file sits under the config dir its launch line pinned, /cfgA here, which
// <run>/configdir names; wake-all runs from a shell whose CLAUDE_CONFIG_DIR is another directory.
const cfgA = neverCleared({ cfg: path.join(tmp, 'cfgA'), configdir: path.join(tmp, 'cfgA') })
test('herdr-core wake-all of that never-cleared orchestrator whose session file sits under the config dir <run>/configdir names, run with another CLAUDE_CONFIG_DIR: it restarts and nudges it by hc send t5, prints orchestrator woken, logs intent then woken, exits 0 and calls no herdr (r2-F1)', async () => {
  assertRestarted(cfgA, await wakeNeverCleared(cfgA, cfgA.coreEnv))
})
// A run started before start wrote <run>/configdir: the shell's CLAUDE_CONFIG_DIR, where the session file sits, is kept.
const noCfgFile = neverCleared({ cfg: path.join(tmp, 'cfgB') })
test('herdr-core wake-all of that never-cleared orchestrator with no <run>/configdir, run with the CLAUDE_CONFIG_DIR its session file sits under: it does not refuse, restarts and nudges it by hc send t5, prints orchestrator woken, logs intent then woken, exits 0 and calls no herdr (r2-F1)', async () => {
  assertRestarted(noCfgFile, await wakeNeverCleared(noCfgFile, { ...noCfgFile.coreEnv, CLAUDE_CONFIG_DIR: path.join(tmp, 'cfgB') }))
})
test('without the sender, the r2-F1 fixtures: the first\'s session file names S-orch under the dir its <run>/configdir names, which is not the CLAUDE_CONFIG_DIR its wake-all runs with; the second has no <run>/configdir and its session file names S-orch under cfgB', () => {
  assert.equal(fs.readFileSync(path.join(cfgA.run, 'configdir'), 'utf8'), path.join(tmp, 'cfgA'))
  assert.ok(cfgA.sessionFile.startsWith(path.join(tmp, 'cfgA') + path.sep))
  assert.notEqual(cfgA.coreEnv.CLAUDE_CONFIG_DIR, path.join(tmp, 'cfgA'))
  assert.ok(!cfgA.sessionFile.startsWith(cfgA.coreEnv.CLAUDE_CONFIG_DIR + path.sep))
  assert.equal(fs.readFileSync(cfgA.sessionFile, 'utf8'), 'S-orch\n')
  assert.equal(fs.existsSync(path.join(noCfgFile.run, 'configdir')), false)
  assert.ok(noCfgFile.sessionFile.startsWith(path.join(tmp, 'cfgB') + path.sep))
  assert.equal(fs.readFileSync(noCfgFile.sessionFile, 'utf8'), 'S-orch\n')
})
// r3-P1: wake-all run from a shell outside herdr-core (no HC_TERMINAL_ID) on a herdr-core run. <run>/host, which the
// lane watcher's start writes, names the run's host; a run with no <run>/host takes the host from the shell, as before.
/** A fixture's herdr-core environment with HC_TERMINAL_ID taken out: a plain shell, or a herdr TUI pane's, beside its fake. */
const plainShell = (fx) => Object.fromEntries(Object.entries(fx.coreEnv).filter(([k]) => k !== 'HC_TERMINAL_ID'))
const hostCore = neverCleared({ host: 'herdr-core' })
test('herdr-core wake-all of that never-cleared orchestrator whose <run>/host names herdr-core, run from a shell with no HC_TERMINAL_ID: it restarts and nudges it by hc send t5, prints orchestrator woken, logs intent then woken, exits 0 and calls no herdr (r3-P1)', async () => {
  assertRestarted(hostCore, await wakeNeverCleared(hostCore, plainShell(hostCore)))
})
const hostNone = neverCleared()
test('herdr-core wake-all of that never-cleared orchestrator with no <run>/host, run from a shell with no HC_TERMINAL_ID: it takes the shell\'s host, the herdr TUI, asks herdr pane get t5, types nothing by hc, and does not report it woken (r3-P1)', async () => {
  const r = await wakeNeverCleared(hostNone, plainShell(hostNone))
  assert.ok(shimLog(hostNone).some((e) => e.argv[0] === 'pane' && e.argv[1] === 'get' && e.argv[2] === 't5'), r.show)
  assert.deepEqual(coreSent(hostNone), [], r.show)
  assert.ok(!r.words.includes('orchestrator woken'), r.show)
  assert.notEqual(r.code, 0, r.show)
})
const hostOdd = neverCleared({ host: 'tmux' })
test('herdr-core wake-all of that never-cleared orchestrator whose <run>/host names tmux, run from a shell with no HC_TERMINAL_ID: non-zero naming that file, no pane call and no events.log line (r3-P1)', async () => {
  const r = await wakeNeverCleared(hostOdd, plainShell(hostOdd))
  assert.notEqual(r.code, 0, r.show)
  assert.match(r.err, /host names "tmux", neither herdr nor herdr-core/, r.show)
  assert.deepEqual(hostOdd.coreLog(), [], r.show)
  assert.equal(shimLog(hostOdd).length, 0, r.show)
  assert.deepEqual(evWords(hostOdd), [], r.show)
})
test('without the sender, the r3-P1 fixtures: the first\'s <run>/host reads herdr-core, the second has no <run>/host, the third\'s reads tmux, the shell they run from has no HC_TERMINAL_ID and the fixture\'s CLAUDE_CONFIG_DIR, and each session file names S-orch under it', () => {
  assert.equal(fs.readFileSync(path.join(hostCore.run, 'host'), 'utf8'), 'herdr-core')
  assert.equal(fs.existsSync(path.join(hostNone.run, 'host')), false)
  assert.equal(fs.readFileSync(path.join(hostOdd.run, 'host'), 'utf8'), 'tmux')
  for (const fx of [hostCore, hostNone]) {
    assert.equal('HC_TERMINAL_ID' in plainShell(fx), false)
    assert.ok(fx.sessionFile.startsWith(plainShell(fx).CLAUDE_CONFIG_DIR + path.sep))
    assert.equal(fs.readFileSync(fx.sessionFile, 'utf8'), 'S-orch\n')
  }
})
test('without the sender, the never-cleared orchestrator fixture: t5 has no restore file under the run\'s TMPDIR, its session file under the fixture\'s CLAUDE_CONFIG_DIR names S-orch, and the fake answers hc get t5 with done before the test plays it', () => {
  const fx = coreFixture({ state: 'done', session: null })
  assert.equal(at(coreOrch, () => fs.existsSync(restoreFile('t5'))), false)
  assert.ok(coreOrch.sessionFile.startsWith(coreOrch.coreEnv.CLAUDE_CONFIG_DIR + path.sep))
  assert.equal(fs.readFileSync(coreOrch.sessionFile, 'utf8'), 'S-orch\n')
  assert.equal(fs.readFileSync(path.join(coreOrch.run, 'tmpdir'), 'utf8'), coreOrch.T)
  const got = JSON.parse(spawnSync(path.join(coreBin, 'hc'), ['get', 't5'], { encoding: 'utf8', env: { ...process.env, ...fx.coreEnv }, ...LIMIT }).stdout)
  assert.deepEqual(got.status, { app: 'claude-code', state: 'done' })
})

test('clause 2x2: every call that wake-all makes carries sender:watcher, though it inherited DCTR_CALLER=orchestrator (E15-D232, D161)', () => {
  // The log read twice, as the old clause read it: once for a call, again for every call's caller.
  assert.ok(shimLog(sel).length > 0)
  const callers = shimLog(sel).map((e) => e.caller)
  assert.deepEqual(callers, callers.map(() => 'sender:watcher'))
})

test('clause 2x13: that wake-all reads each pane under a claim of its own naming that pane and its pid, and leaves no claim behind (E15 Messages)', () => {
  const selGets = shimLog(sel).filter((e) => e.argv[1] === 'get')
  assert.ok(selGets.length > 0)
  for (const e of selGets) assert.ok((e.claims || []).some((c) => c.pane === e.argv[2] && c.pid === rSel.pid), JSON.stringify([e.argv[2], e.claims]))
  assert.deepEqual(claims(sel), [])
})

test('clause 2x3: wake-all under env -i with PATH, HOME and the two wake-all timing overrides alone: exit 0, every call tagged sender:watcher, a typer\'s claim under <run>/tmpdir holds a\'s wake through two retries, and a\'s restart and nudge come only after the claim is removed; b is restarted and nudged (E15-D232)', async () => {
  // E15-D232: from a bare shell, the claims read under <run>/tmpdir.
  const bare = wakeFx({ a: {}, b: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`, `${L(2)} b account 2026-11-09T12:00:00Z`] })
  const typerClaim = at(bare, () => path.join(autoCycleDir(), `typer.${paneToken(PANE)}.claim`))
  write(typerClaim, JSON.stringify({ pid: process.pid, pane: PANE }))
  setShim(bare, { panes: { ...JSON.parse(fs.readFileSync(path.join(bare.dir, 'shim.json'), 'utf8')).panes, [PANE]: { status: 'idle', session: 'S-a', busy: 0, on: [{ n: 3, rm: typerClaim }] } } })
  const r = await wakeAll(bare, { clean: true })
  const bareLog = shimLog(bare), removedAt = bareLog.findIndex((e) => e.removed === typerClaim)
  const aTypedAt = bareLog.map((e, i) => (e.typed?.pane === PANE ? i : -1)).filter((i) => i >= 0)
  assert.equal(r.code, 0, wshow(bare, r))
  for (const e of bareLog) assert.equal(e.caller, 'sender:watcher')
  assert.ok(removedAt >= 0, wshow(bare, r))
  assert.equal(aTypedAt.length, 3, wshow(bare, r))
  assert.ok(aTypedAt[0] > removedAt, wshow(bare, r))
  assert.equal(evWords(bare).filter((w) => w === `retry a ${L(1)}`).length, 2, wshow(bare, r))
  assert.deepEqual(textsTo(bare, 'b'), restarted(bare, 'b', NUDGE))
})

// E15-D113, D239: no agent and busy.
const skips = wakeFx({ x: { noAgent: true }, y: { status: 'working' } }, { limits: [`${L(1)} x account 2026-11-09T12:00:00Z`, `${L(2)} y account 2026-11-09T12:00:00Z`] })
let rSkips, rSkips2, skipsGets1, skipsAllGets1
test('clause 2x4: a selected pane with no agent and one busy throughout, wake-all run twice: no typing call to either, and the first run ends by itself, not killed by the 60 s watchdog, and exits 1 (E15-D113)', async () => {
  rSkips = await wakeAll(skips)
  skipsGets1 = shimLog(skips).filter((e) => e.argv[1] === 'get' && e.argv[2] === skips.pane.x).length
  skipsAllGets1 = shimLog(skips).filter((e) => e.argv[1] === 'get').length
  rSkips2 = await wakeAll(skips)
  assert.equal(typed(skips).length, 0, wshow(skips, rSkips))
  // The retry window bounds the run: a wake-all that never gives up on y is killed by the watchdog.
  assert.equal(rSkips.killed, false, wshow(skips, rSkips))
  assert.equal(rSkips.code, 1, wshow(skips, rSkips))
})

test('clause 2x5: the first pass writes exactly skip x <L> no-agent and retry y <L> working, each naming the limit line\'s time, before any retry, and every later line names y (E15-D239)', () => {
  assert.deepEqual(evWords(skips).slice(0, 2), [`skip x ${L(1)} no-agent`, `retry y ${L(2)} working`], wshow(skips, rSkips))
  for (const w of evWords(skips).slice(2)) assert.match(` ${w} `, / y /)
})

test('clause 2x5b: the second run reads no pane, the no-agent skip line settling x and the unwoken line y, and prints no line; x was read once in the first run and in all (XS-33, XS-35)', () => {
  assert.equal(skipsGets1, 1)
  assert.equal(shimLog(skips).filter((e) => e.argv[1] === 'get').length, skipsAllGets1, wshow(skips, rSkips2))
  assert.equal(rSkips2.words.length, 0)
  assert.equal(shimLog(skips).filter((e) => e.argv[1] === 'get' && e.argv[2] === skips.pane.x).length, 1)
})

test('clause 2x5c: a pane whose agent session is an empty string, or null, has no agent: skip z <L> no-agent and skip n <L> no-agent, nothing typed (XS-33)', async () => {
  const blankSession = wakeFx({ z: { session: '' }, n: { noAgent: 'null' } }, { limits: [`${L(1)} z account 2026-11-09T12:00:00Z`, `${L(2)} n account 2026-11-09T12:00:00Z`] })
  const r = await wakeAll(blankSession)
  assert.deepEqual(evWords(blankSession), [`skip z ${L(1)} no-agent`, `skip n ${L(2)} no-agent`], wshow(blankSession, r))
  assert.equal(typed(blankSession).length, 0)
})

// E15-D233, D241, D245: retries, their bound, and a later run.
const retries = wakeFx({ p: { failGets: 4 }, q: {}, r: { empty: true } }, { limits: [`${L(1)} p account 2026-11-09T12:00:00Z`, `${L(2)} q account 2026-11-09T12:00:00Z`, `${L(3)} r account 2026-11-09T12:00:00Z`] })
at(retries, () => write(path.join(autoCycleDir(), `other.${paneToken(retries.pane.q)}.claim`), JSON.stringify({ pid: process.pid, pane: retries.pane.q })))
let rRetry1, rRetry2
test('clause 2x6: retries: p, whose read fails four times, is woken once with its restart and nudge, beside four retry p failed lines; q (another claim) and r ({}) each get exactly one unwoken line after the window, nothing typed, and no pane read or typing call reaches them after it, in that run or a second one; r\'s retry names empty and q has at most 13 retries (E15-D233)', async () => {
  const retryEnv = { env: { DCTR_WAKEALL_RETRY_MS: '100', DCTR_WAKEALL_WINDOW_MS: '1000' } }
  rRetry1 = await wakeAll(retries, retryEnv); rRetry2 = await wakeAll(retries, retryEnv)
  const unwokenAt = (r) => Date.parse(evLines(retries).find((l) => l.split(' ')[1] === 'unwoken' && l.split(' ')[2] === r)?.split(' ')[0] ?? 'x')
  const lateCalls = ['q', 'r'].filter((r) => shimLog(retries).some((e) => e.argv.includes(retries.pane[r]) && !(e.t <= unwokenAt(r))))
  assert.equal(evWords(retries).filter((w) => w.startsWith('woken p')).length, 1, wshow(retries, rRetry1))
  assert.deepEqual(textsTo(retries, 'p'), restarted(retries, 'p', NUDGE))
  for (const r of ['q', 'r']) {
    assert.equal(evWords(retries).filter((w) => w.startsWith(`unwoken ${r} `)).length, 1, r)
    assert.equal(typedTo(retries, r).length, 0, r)
  }
  assert.deepEqual(lateCalls, [])
  assert.equal(evWords(retries).filter((w) => w === `retry p ${L(1)} failed`).length, 4)
  assert.ok(evWords(retries).includes(`retry r ${L(3)} empty`))
  assert.ok(evWords(retries).filter((w) => w.startsWith('retry q ')).length <= 13)
})

test('clause 2x7: the first of those runs prints p woken, q unwoken and r unwoken and exits 1; the second selects none and exits 0 (E15-D241, D245)', () => {
  assert.deepEqual([...rRetry1.words].sort(), ['p woken', 'q unwoken', 'r unwoken'])
  assert.equal(rRetry1.code, 1)
  assert.equal(rRetry2.words.length, 0)
  assert.equal(rRetry2.code, 0)
})

test('clause 2x6b: a role whose record cannot be read, retried with a 200 ms interval over a 1000 ms window: between 1 and 7 retry u record lines naming L(1), then one unwoken u line naming L(1), nothing typed', async () => {
  // A record retry makes no pane call, so only the retry interval spaces its tries.
  const noRecord = wakeFx({ u: {} }, { limits: [`${L(1)} u account 2026-11-09T12:00:00Z`] })
  fs.rmSync(path.join(noRecord.dir, 'lane-u', 'docs', 'records', 'u.md'))
  const r = await wakeAll(noRecord, { env: { DCTR_WAKEALL_RETRY_MS: '200', DCTR_WAKEALL_WINDOW_MS: '1000' } })
  const retries = evWords(noRecord).filter((w) => w.startsWith('retry u '))
  // At least one retry even if the process is suspended past the window after its first; at most 7, a margin over what 200 ms
  // spacing fits in the window.
  assert.ok(retries.length >= 1 && retries.length <= 7, `${retries.length} retries: ${wshow(noRecord, r)}`)
  assert.deepEqual(evWords(noRecord).filter((w) => /^(retry|unwoken) u /.test(w)), [...retries.map(() => `retry u ${L(1)} record`), `unwoken u ${L(1)}`])
  assert.equal(typedTo(noRecord, 'u').length, 0)
})

test('clause 2x8: a handed-off role whose pane never reads ready after /clear, and a nudge-only role whose typing call fails: each ends with exactly one unfinished line and no woken line, a\'s pane gets its restart and /clear once and nothing more, n\'s only the /exit that failed, the first run exits 1, a second run types nothing, and a\'s lines are intent then unfinished (E15-D234)', async () => {
  // E15-D234: a partial wake.
  const partial = wakeFx({ a: {}, n: { typeFail: true } }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`, `${L(2)} n account 2026-11-09T12:00:00Z`],
    shim: { busyAfterTypeMs: 60000 } })
  write(partial.record, '- State: Open\n- auto-cycle: warned S-a 20%\n')
  handed(partial, { latch: ['S-a'], warnedAt: H2 - 60000, handoffAt: H2, session: 'S-a', transcript: [asst(H2 - 120000), toolResult(H2 + 1000)] })
  const rPart1 = await wakeAll(partial), afterFirst = typed(partial).length
  await wakeAll(partial)
  for (const r of ['a', 'n']) {
    assert.equal(evWords(partial).filter((w) => w.startsWith(`unfinished ${r} `)).length, 1, `${r}: ${wshow(partial, rPart1)}`)
    assert.equal(evWords(partial).some((w) => w.startsWith(`woken ${r} `)), false, r)
  }
  assert.deepEqual(textsTo(partial, 'a'), restarted(partial, 'a', '/clear'))
  assert.deepEqual(textsTo(partial, 'n'), ['/exit'])
  assert.equal(typed(partial).length, afterFirst)
  assert.equal(rPart1.code, 1)
  assert.deepEqual(evWords(partial).filter((w) => / a /.test(` ${w} `)), [`intent a ${L(1)}`, `unfinished a ${L(1)}`])
})

// E15-D240, D241, D245: interrupted runs.
const intr = wakeFx({ a: {}, b: {}, c: {}, d: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`, `${L(1)} b account 2026-11-09T12:00:00Z`, `${L(2)} c account 2026-11-09T12:00:00Z`, `${L(3)} d account 2026-11-09T12:00:00Z`],
  events: [`2026-11-09T04:59:00.000Z intent d ${L(3)}`, `2026-11-09T04:59:01.000Z intent d ${L(3)}`, `2026-11-09T05:00:00.000Z intent a ${L(1)}`, `2026-11-09T05:00:01.000Z intent b ${L(1)}`, `2026-11-09T05:00:02.000Z woken b ${L(1)}`,
    `2026-11-09T05:00:03.000Z intent c ${L(2)}`, `2026-11-09T05:00:04.000Z retry c ${L(2)}`] })
let rIntr
test('clause 2x9: on start an intent with nothing after it becomes exactly one unfinished line, two such intents for one role and limit one line too, one closed by woken or retry none, over three runs: a and d are never typed to, b neither, and c is restarted and woken once (E15-D240)', async () => {
  rIntr = [await wakeAll(intr), await wakeAll(intr), await wakeAll(intr)]
  assert.equal(evWords(intr).filter((w) => w === `unfinished a ${L(1)}`).length, 1, wshow(intr, rIntr[0]))
  assert.equal(evWords(intr).filter((w) => w === `unfinished d ${L(3)}`).length, 1)
  assert.equal(typedTo(intr, 'd').length, 0)
  assert.equal(evWords(intr).some((w) => /^unfinished [bc] /.test(w)), false)
  assert.equal(typedTo(intr, 'a').length, 0)
  assert.deepEqual(textsTo(intr, 'c'), restarted(intr, 'c', NUDGE))
  assert.equal(typedTo(intr, 'b').length, 0)
})

test('clause 2x10: the first run after the interruption prints unfinished a and d and woken c and exits 1 (E15-D241, D245)', () => {
  assert.deepEqual([...rIntr[0].words].sort(), ['a unfinished', 'c woken', 'd unfinished'], JSON.stringify(rIntr.map((r) => [r.words, r.code])))
  assert.equal(rIntr[0].code, 1)
})

test('clause 2x11: a second wake-all while the first holds wake-all.lock inside a wake exits non-zero with no pane read and no events.log line, and the first\'s intent ends unfinished once, its lock removed (E15-D242)', async () => {
  // E15-D242: the lock.
  const locked = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`], shim: { busyAfterTypeMs: 60000 } })
  write(locked.record, '- State: Open\n- auto-cycle: warned S-a 20%\n')
  handed(locked, { latch: ['S-a'], warnedAt: H2 - 60000, handoffAt: H2, session: 'S-a', transcript: [asst(H2 - 120000), toolResult(H2 + 1000)] })
  const firstRun = wakeAll(locked)
  const lockT0 = Date.now()
  while (!evWords(locked).some((w) => w.startsWith('intent a ')) && Date.now() - lockT0 < 8000) sleep(50)
  sleep(300)
  const evBefore = evLines(locked).length, rSecond = await wakeAll(locked), evAfterSecond = evLines(locked).slice(evBefore)
  const rFirst = await firstRun
  assert.notEqual(rSecond.code, 0, wshow(locked, rSecond) + ` first ${rFirst.code}`)
  assert.equal(shimLog(locked).some((e) => e.ppid === rSecond.pid), false)
  assert.deepEqual(evAfterSecond, [])
  assert.equal(evWords(locked).filter((w) => w.startsWith('unfinished a ')).length, 1)
  assert.equal(fs.existsSync(path.join(locked.run, 'wake-all.lock')), false)
})

test('clause 2x16: a wake-all whose lock stops naming it during its first pane read types nothing, says so and exits non-zero, the lock still holding the line written onto it (WB30)', async () => {
  // WB30: the shim's first pane read writes a line onto the lock, so it no longer reads as this wake-all's.
  const stolen = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  setShim(stolen, { onFirstRead: { file: path.join(stolen.run, 'wake-all.lock'), line: 'taken' } })
  const r = await wakeAll(stolen)
  assert.equal(typedTo(stolen, 'a').length, 0, wshow(stolen, r))
  assert.notEqual(r.code, 0)
  assert.match(r.out, /no longer names this wake-all/)
  assert.match(fs.readFileSync(path.join(stolen.run, 'wake-all.lock'), 'utf8'), /taken/)
})

// WB42: the lock is re-read before every typing call, not only the first: lost on the typing call `on` names (the
// /clear by default, or 2x17b's resume line), no later line follows. Its twin, the lock kept, types all three.
const handedWake = (onType, on = '/clear') => {
  const fx = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  write(fx.record, '- State: Open\n- auto-cycle: warned S-a 20%\n')
  handed(fx, { latch: ['S-a'], warnedAt: H2 - 60000, handoffAt: H2, session: 'S-a', transcript: [asst(H2 - 120000), toolResult(H2 + 1000)] })
  setShim(fx, { busyAfterType: 2, clearSession: 'S-next', ...(onType ? { onType: { text: on, file: path.join(fx.run, 'wake-all.lock'), line: 'taken' } } : {}) })
  return fx
}
test('clause 2x17: a handed-off wake whose lock stops naming it after its /clear types no resume line or nudge, says so and exits non-zero; with the lock kept the same wake types all three after its restart and exits 0 (WB42)', async () => {
  const keptFx = handedWake(false), lostFx = handedWake(true)
  const rKept = await wakeAll(keptFx), rLost = await wakeAll(lostFx)
  assert.deepEqual(textsTo(keptFx, 'a'), restarted(keptFx, 'a', '/clear', RESUME_LINE, NUDGE), wshow(keptFx, rKept))
  assert.equal(rKept.code, 0)
  assert.deepEqual(textsTo(lostFx, 'a'), restarted(lostFx, 'a', '/clear'), wshow(lostFx, rLost))
  assert.notEqual(rLost.code, 0)
  assert.match(rLost.out, /no longer names this wake-all/)
})

test('clause 2x17b: a handed-off wake whose lock stops naming it after its resume line types no nudge, says so and exits non-zero (WC1)', async () => {
  const lostLate = handedWake(true, RESUME_LINE)
  const r = await wakeAll(lostLate)
  assert.deepEqual(textsTo(lostLate, 'a'), restarted(lostLate, 'a', '/clear', RESUME_LINE), wshow(lostLate, r))
  assert.notEqual(r.code, 0)
  assert.match(r.out, /no longer names this wake-all/)
})

test('clause 2x20: the lock lost on a\'s nudge: a is reported woken, b, refused at its typing call, retry; exit 1, a restarted and nudged, nothing typed to b (WC3, E15-D241)', async () => {
  // WC3: a role woken before the lock was lost keeps its word; the role after it, refused at its typing call, is retry.
  const kept = wakeFx({ a: {}, b: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`, `${L(2)} b account 2026-11-09T12:00:00Z`] })
  setShim(kept, { onType: { text: NUDGE, file: path.join(kept.run, 'wake-all.lock'), line: 'taken' } })
  const r = await wakeAll(kept)
  assert.deepEqual([...r.words].sort(), ['a woken', 'b retry'], wshow(kept, r))
  assert.equal(r.code, 1)
  assert.deepEqual(textsTo(kept, 'a'), restarted(kept, 'a', NUDGE))
  assert.equal(typedTo(kept, 'b').length, 0)
})

test('clause 2x21: wake-all on an idle role types /exit, then its launch line with --resume and its session once the pane reads no agent session, then the nudge once it reads idle again; exit 0, intent then woken (L12)', async () => {
  // L12: wake-all restarts each session before it wakes it, so the new process reads the login the owner rolled to.
  const rs = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  const r = await wakeAll(rs)
  const rsLog = shimLog(rs), rsAt = (text) => rsLog.findIndex((e) => e.typed?.text === text)
  const rsLine = `${launchOf(rs, 'a')} --resume S-a`
  const rsGone = rsLog.slice(rsAt('/exit') + 1, rsAt(rsLine)).some((e) => e.argv[1] === 'get' && e.status === 'no-agent')
  const rsBack = rsLog.slice(rsAt(rsLine) + 1, rsAt(NUDGE)).some((e) => e.argv[1] === 'get' && e.status === 'idle')
  assert.deepEqual(textsTo(rs, 'a'), restarted(rs, 'a', NUDGE), wshow(rs, r))
  assert.equal(rsGone, true)
  assert.equal(rsBack, true)
  assert.equal(r.code, 0)
  assert.deepEqual(evWords(rs), [`intent a ${L(1)}`, `woken a ${L(1)}`])
})

// L12: a restart cut short. /exit that never takes ends after the exit wait's give-up with only /exit typed; a session
// that comes back as another, or never comes back within the start wait, gets no line after the restart line.
const RS_CASES = [
  ['the session never exits', { exitIgnored: true }, ['/exit'], [9500, 13000]],
  ['another session comes back', { resumeAs: 'S-other' }, null, [0, 13000]],
  ['no session comes back', { resumeFails: true }, null, [1400, 5000]],
  ['the pane reads working with no session field after /exit', { exitBare: true }, ['/exit'], [9500, 13000]],
  ['the pane reads unknown with a truthy session value that is not a string after /exit', { exitOdd: true }, ['/exit'], [9500, 13000]],
]
test('clause 2x22: a restart cut short: /exit that never takes, or after which the pane reads working with no session field or unknown with a truthy session value that is not a string (42), types nothing more and ends after 9.5 s to 13 s; a session that comes back as another gets nothing after the restart line, and none within DCTR_WAKEALL_START_MS of 1.5 s gives up between 1.4 s and 5 s; each prints a unfinished, exits 1 and logs intent then unfinished (L12)', async () => {
  for (const [label, shim, want, [lo, hi]] of rows(RS_CASES)) {
    const fx = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`], shim })
    const r = await wakeAll(fx, { env: { DCTR_WAKEALL_START_MS: '1500' } })
    const lines = want ?? ['/exit', `${launchOf(fx, 'a')} --resume S-a`]
    assert.deepEqual(textsTo(fx, 'a'), lines, `${label}: took ${r.took} ${wshow(fx, r)}`)
    assert.deepEqual(r.words, ['a unfinished'], label)
    assert.equal(r.code, 1, label)
    assert.deepEqual(evWords(fx), [`intent a ${L(1)}`, `unfinished a ${L(1)}`], label)
    assert.ok(r.took >= lo, `${label}: took ${r.took}`)
    assert.ok(r.took <= hi, `${label}: took ${r.took}`)
  }
})

test('clause 2x23: a pane whose session id is not a plain token: nothing typed, exit 1, each try retry a <L> session, then unwoken, and no intent line (L12)', async () => {
  // L12: a session id is typed into a shell, so one that is not a plain token is never typed: retry, then unwoken.
  const unsafe = wakeFx({ a: { session: 'S-a;touch x' } }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  const r = await wakeAll(unsafe)
  assert.equal(typed(unsafe).length, 0, wshow(unsafe, r))
  assert.equal(r.code, 1)
  assert.ok(evWords(unsafe).includes(`retry a ${L(1)} session`), wshow(unsafe, r))
  assert.equal(evWords(unsafe).at(-1), `unwoken a ${L(1)}`)
  for (const w of evWords(unsafe).slice(0, -1)) assert.equal(w, `retry a ${L(1)} session`)
  assert.equal(evWords(unsafe).some((w) => w.startsWith('intent ')), false)
})

test('clause 2x24: a pane that reports another session at the wake\'s first read after a restart read ready on S-a: nothing typed after the restart line, a unfinished, exit 1 (L12)', async () => {
  // L12 repair: the shim switches the session on the fourth pane read: wake-all's, the exit wait's, the start wait's, deliver's.
  const swapped = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`], shim: { events: [{ n: 4, session: 'S-T' }] } })
  const r = await wakeAll(swapped)
  assert.deepEqual(textsTo(swapped, 'a'), restarted(swapped, 'a'), wshow(swapped, r))
  assert.deepEqual(r.words, ['a unfinished'])
  assert.equal(r.code, 1)
})

// L12 repair: a role whose record cannot be read, or whose restart line would pass herdr's 1,024-byte limit on a typed
// line, is never restarted: nothing typed, each try retry with its reason, then unwoken.
const noRec = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
fs.rmSync(path.join(noRec.lane, 'SESSION_MEMORY.md'))
const longLine = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
const longLaunch = `sh '/${'d'.repeat(1010)}.sh'`
write(path.join(longLine.run, 'lane.log'), `2026-11-08T09:00:00Z orchestrator create a ${PANE} ${longLine.lane} ${longLaunch}\n`)
let rNoRec, rLong
test('clause 2x25b: a role whose record cannot be read is refused before its pane is read: no pane get and no call at all, since wake-all looks the record up before it reads the pane (L12)', async () => {
  rNoRec = await wakeAll(noRec); rLong = await wakeAll(longLine)
  assert.equal(shimLog(noRec).filter((e) => e.argv[1] === 'get').length, 0, JSON.stringify(shimLog(noRec).map((e) => e.argv.join(' '))))
  assert.equal(shimLog(noRec).length, 0)
})

test('clause 2x25: a role whose record cannot be read, and one whose launch line with --resume and its session passes 1,024 bytes (its launch line alone within it): nothing typed, exit 1, each try retry a <L> record or line, then unwoken (L12)', () => {
  for (const [fx, r, why] of [[noRec, rNoRec, 'record'], [longLine, rLong, 'line']]) {
    assert.equal(typed(fx).length, 0, `${why}: ${wshow(fx, r)}`)
    assert.equal(r.code, 1, why)
    assert.equal(evWords(fx).at(-1), `unwoken a ${L(1)}`, why)
    assert.ok(evWords(fx).slice(0, -1).length > 0, why)
    for (const w of evWords(fx).slice(0, -1)) assert.equal(w, `retry a ${L(1)} ${why}`)
  }
  assert.ok(Buffer.byteLength(longLaunch) <= 1024)
  assert.ok(Buffer.byteLength(`${longLaunch} --resume S-a`) > 1024)
})

test('clause 2x26: after a restart that read ready, a nudge whose typing call fails, and a wake that plans no line because a claim file that cannot be parsed appeared on the third pane read: restart lines typed (and the failed nudge attempted), each a unfinished, exit 1 (L12)', async () => {
  const nudgeFails = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`], shim: { typeFailText: NUDGE } })
  const lateClaim = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  setShim(lateClaim, { events: [{ n: 3, file: at(lateClaim, () => path.join(autoCycleDir(), 'late.claim')), line: 'not json' }] })
  const rNudgeFails = await wakeAll(nudgeFails), rLateClaim = await wakeAll(lateClaim)
  assert.deepEqual(textsTo(nudgeFails, 'a'), restarted(nudgeFails, 'a', NUDGE), wshow(nudgeFails, rNudgeFails))
  assert.deepEqual(rNudgeFails.words, ['a unfinished'])
  assert.equal(rNudgeFails.code, 1)
  assert.deepEqual(textsTo(lateClaim, 'a'), restarted(lateClaim, 'a'), wshow(lateClaim, rLateClaim))
  assert.deepEqual(rLateClaim.words, ['a unfinished'])
  assert.equal(rLateClaim.code, 1)
})

test('clause 2x18: after wake-all loses its lock on a\'s wake, b, never tried, is still reported, with retry, and nothing is typed to either; exit 1 (WB41, E15-D241)', async () => {
  const cut = wakeFx({ a: {}, b: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`, `${L(2)} b account 2026-11-09T12:00:00Z`] })
  setShim(cut, { onFirstRead: { file: path.join(cut.run, 'wake-all.lock'), line: 'taken' } })
  const r = await wakeAll(cut)
  assert.deepEqual([...r.words].sort(), ['a retry', 'b retry'], wshow(cut, r))
  assert.equal(r.code, 1)
  assert.equal(typed(cut).length, 0)
})

test('clause 2x19: a role reconciled to unfinished at start is not selected for its newer limit in that run: reported unfinished, nothing typed, exit 1, no intent for the newer limit (WB43, Design step 3)', async () => {
  const recon = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`, `${L(2)} a account 2026-11-09T13:00:00Z`],
    events: [`2026-11-09T05:00:00.000Z intent a ${L(1)}`] })
  const r = await wakeAll(recon)
  assert.deepEqual(r.words, ['a unfinished'], wshow(recon, r))
  assert.equal(typedTo(recon, 'a').length, 0)
  assert.equal(r.code, 1)
  assert.equal(evWords(recon).some((w) => w.startsWith(`intent a ${L(2)}`)), false)
})

test('clause 2x14: a wake-all.lock whose pid has exited is replaced and the run exits 0 having restarted and nudged a; an empty lock refuses non-zero with no call (E15-D242)', async () => {
  const relock = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  write(path.join(relock.run, 'wake-all.lock'), `pid ${sp('true', []).pid}\nns -\ntoken \n`)
  const rDead = await wakeAll(relock)
  const torn = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  write(path.join(torn.run, 'wake-all.lock'), '')
  const rTorn = await wakeAll(torn)
  assert.equal(rDead.code, 0, wshow(relock, rDead))
  assert.deepEqual(textsTo(relock, 'a'), restarted(relock, 'a', NUDGE))
  assert.notEqual(rTorn.code, 0, wshow(torn, rTorn))
  assert.equal(shimLog(torn).length, 0)
})

test('clause 2x15: with both overrides set empty, wake-all retries a working pane every 30000 ms and writes unwoken after 20 such waits, the 600000 ms window, exiting 1 (E15 Recovery, XS-35)', async () => {
  // WB27: a preload makes every long wait instant and moves Date.now on by it, logging each, so the defaults run in milliseconds.
  const clockLog = path.join(tmp, 'clock.log'), preload = path.join(tmp, 'clock.mjs')
  write(preload, `import fs from 'node:fs'
const real = Date.now, wait = Atomics.wait
let skew = 0
Date.now = () => real() + skew
Atomics.wait = (a, i, v, ms) => { if (ms >= 1000) { skew += ms; fs.appendFileSync(${JSON.stringify(clockLog)}, ms + '\\n'); return 'timed-out' } return wait(a, i, v, ms) }
`)
  const dflt = wakeFx({ a: { status: 'working' } }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  const r = await wakeAll(dflt, { env: { DCTR_WAKEALL_RETRY_MS: '', DCTR_WAKEALL_WINDOW_MS: '', NODE_OPTIONS: `--import=${preload}` } })
  const waits = fs.existsSync(clockLog) ? fs.readFileSync(clockLog, 'utf8').split('\n').filter(Boolean).map(Number) : []
  assert.equal(waits.length, 20, JSON.stringify([waits, wshow(dflt, r)]))
  for (const w of waits) assert.equal(w, 30000)
  assert.equal(evWords(dflt).filter((w) => w.startsWith('retry a ')).length, 20)
  assert.equal(evWords(dflt).at(-1), `unwoken a ${L(1)}`)
  assert.equal(r.code, 1)
})

test('clause 2x12: wake-all refuses non-zero with no pane call and no events.log line contained, and with no <run>/tmpdir rather than use the system temp directory', async () => {
  const refusals = wakeFx({ a: {} }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  const rCont = await wakeAll(refusals, { env: { DCTR_VIEW_REQUEST_DIR: path.join(refusals.dir, 'vr') } })
  fs.rmSync(path.join(refusals.run, 'tmpdir'))
  const rNoTmp = await wakeAll(refusals)
  assert.notEqual(rCont.code, 0, wshow(refusals, rCont))
  assert.notEqual(rNoTmp.code, 0, wshow(refusals, rNoTmp))
  assert.equal(shimLog(refusals).length, 0)
  assert.equal(evLines(refusals).length, 0)
})

// ---------------------------------------------------------------- clause 2: the restore file and the warned line (E15-D276, E15-D277)

// E15-D276: after /clear the pane reports the new session at once and reads ready, and only on the third pane read
// after it does the restore file name that session. The resume line waits for the restore file.
const lateRestore = () => {
  const fx = fixture({ laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { clearSession: 'S-next', restoreAfterGets: 3 } })
  handed(fx, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
  return fx
}
test('clause 2z: wake on a handed-off pane whose restore file names the new session only on the third pane read after /clear: exit 0, /clear, the resume line and the nudge typed once each, the resume line only once the restore file names the session herdr reports, S-next (E15-D276)', async () => {
  const lateFx = lateRestore()
  const r = await sender(lateFx, ['wake', 'a'])
  const resumeAt = shimLog(lateFx).filter((e) => e.typed?.text === RESUME_LINE)
  assert.equal(r.code, 0, show(lateFx, r))
  assert.deepEqual(typed(lateFx), THREE)
  assert.equal(resumeAt.length, 1)
  assert.equal(resumeAt[0].paneSession, 'S-next')
  assert.equal(resumeAt[0].restored, 'S-next')
})

// The same pane whose restore file never names the new session, its reads quick, and its twin whose reads after
// /clear take 6 s, so the last read of the resume line's wait is cut off by the time left. Each wake gives up by
// itself before the resume line, ending on whichever give-up line its last read reached; the test judges what it
// did and that it printed no woke line, never which give-up line it printed.
const NEVER_HELD = '20261118T000000000Z.2.md'
const NEVER = [['quick reads', {}], ['reads after /clear taking 6 s', { delayAfterClearMs: 6000 }]]
test('clause 2z2: wake on a handed-off pane whose restore file never names the new session, its reads quick or cut off by the time left: exit 0, no woke line printed, /clear the one line typed and never the resume line, the held message and its pending marker as they were, and the wake ending by itself 9.5 s to 13 s after /clear (E15-D276)', async () => {
  // Both wakes run before either fixture is judged, so a late change to the first during the second is seen.
  const ran = []
  for (const [label, extra] of rows(NEVER)) {
    const fx = fixture({ laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { clearSession: 'S-next', restoreAfterGets: 1e9, ...extra } })
    handed(fx, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
    write(path.join(fx.run, 'held/a', NEVER_HELD), 'held before'); write(path.join(fx.run, 'pending/a', NEVER_HELD), '')
    ran.push([label, fx, await sender(fx, ['wake', 'a'])])
  }
  for (const [label, fx, r] of ran) {
    const clearAt = shimLog(fx).find((e) => e.typed?.text === '/clear')?.t
    const detail = `${label}: ${r.end - (clearAt ?? NaN)} ms after /clear; ${show(fx, r)}; pending ${JSON.stringify(pendingOf(fx))}`
    // From the /clear's typing call the resume line's wait runs its own WAKE_GIVE_UP_MS and then ends.
    // Either give-up line may end it; a woke line, which the orchestrator reads as the role woken, never may.
    assert.equal(r.code, 0, detail)
    assert.equal(WOKE.test(r.out), false, detail)
    assert.deepEqual(typed(fx), [`${PANE}|/clear`], detail)
    assert.equal(typed(fx).includes(`${PANE}|${RESUME_LINE}`), false, detail)
    assert.deepEqual(held(fx).map((f) => path.basename(f)), [NEVER_HELD], detail)
    assert.equal(fs.readFileSync(path.join(fx.run, 'held/a', NEVER_HELD), 'utf8'), 'held before', detail)
    assert.deepEqual(pendingOf(fx), [NEVER_HELD], detail)
    assert.notEqual(clearAt, undefined, detail)
    assert.ok(r.end - clearAt >= 9500, detail)
    assert.ok(r.end - clearAt <= 13000, detail)
  }
})

// E15-D277: a warned session not handed off (its handoff predates the warning), with one held message and its marker;
// its twin carries no warned line. wake types nothing into the first and nudges the second; wake-all nudges the first.
const HELD = '20261118T000000000Z.1.md'
const warnedFx = (warned) => {
  const fx = fixture({ laneRecord: `- State: Open\n${warned ? '- auto-cycle: warned S 20%\n' : ''}` })
  handed(fx, { latch: ['S'], warnedAt: H + 60000, handoffAt: H, session: 'S', transcript: clean })
  write(path.join(fx.run, 'held/a', HELD), 'probe message'); write(path.join(fx.run, 'pending/a', HELD), '')
  return fx
}
test('clause 2z3: wake on a warned session that has not handed off exits 0, types nothing, prints that a warned line names it and no woke line, and leaves the held message and its pending marker; its twin with no warned line exits 0, is nudged once and its marker removed (E15-D277)', async () => {
  const wWarned = warnedFx(true), wTwin = warnedFx(false)
  const rWarned = await sender(wWarned, ['wake', 'a']), rTwin = await sender(wTwin, ['wake', 'a'])
  assert.equal(rWarned.code, 0, show(wWarned, rWarned))
  assert.equal(typed(wWarned).length, 0)
  assert.match(rWarned.out, /a warned line names S: nothing typed/)
  assert.equal(WOKE.test(rWarned.out), false)
  assert.equal(fs.readFileSync(path.join(wWarned.run, 'held/a', HELD), 'utf8'), 'probe message')
  assert.deepEqual(pendingOf(wWarned), [HELD])
  assert.equal(rTwin.code, 0, show(wTwin, rTwin))
  assert.deepEqual(typed(wTwin), nudged())
  assert.deepEqual(pendingOf(wTwin), [])
})

test('clause 2z4: wake-all on a warned session that has not handed off still restarts it, nudges it once and reports it woken, exit 0 (E15-D277)', async () => {
  const waWarned = wakeFx({ a: { session: 'S' } }, { limits: [`${L(1)} a account 2026-11-09T12:00:00Z`] })
  write(waWarned.record, '- State: Open\n- auto-cycle: warned S 20%\n')
  handed(waWarned, { latch: ['S'], warnedAt: H + 60000, handoffAt: H, session: 'S', transcript: clean })
  const r = await wakeAll(waWarned)
  assert.equal(r.code, 0, wshow(waWarned, r))
  assert.deepEqual(textsTo(waWarned, 'a'), ['/exit', `${launchOf(waWarned, 'a')} --resume S`, NUDGE])
  assert.deepEqual(r.words, ['a woken'])
})

// E15-D277, a warning that lands during the wait: the pane reads working on wake's first read and its second, and the
// shim appends a warned line while it handles the third read, before it replies idle. So the line is written within that
// read, and the sender, whose calls run one after another, can see it only in a record read after that reading
// returns. The line names the pane's session, or,
// in the twin, another session.
const LW_READ = 3
const lateWarnFx = (named) => {
  const fx = fixture({ laneRecord: '- State: Open\n' })
  handed(fx, { latch: ['S'], warnedAt: H + 60000, handoffAt: H, session: 'S', transcript: clean })
  write(path.join(fx.run, 'held/a', HELD), 'probe message'); write(path.join(fx.run, 'pending/a', HELD), '')
  setShim(fx, { panes: { [PANE]: { status: 'idle', session: 'S', busy: 2 } }, events: [{ n: LW_READ, file: fx.record, line: `- auto-cycle: warned ${named} 20%` }] })
  return fx
}
// In the sender's own run: the read carrying the warned line reads ready, no pane read follows it, and a nudge, where
// one is typed, is typed after it.
const landedReady = (fx, k) => { const log = shimLog(fx), ev = log.findIndex((e) => e.event === k), nu = log.findIndex((e) => e.typed?.text === NUDGE)
  return ev >= 0 && log[ev].status === 'idle' && !log.slice(ev + 1).some((e) => e.argv[0] === 'pane' && e.argv[1] === 'get') && (nu < 0 || nu > ev) }
test('clause 2z5: a warned line naming the pane\'s session written while wake waits for a ready reading, on the pane read that returns ready: exit 0, nothing typed, the sender\'s line saying a warned line names S printed and no woke line, the held message and its pending marker kept; the twin whose late line names another session exits 0, is nudged once, prints woke and its marker is removed (E15-D277)', async () => {
  const lwS = lateWarnFx('S'), lwOther = lateWarnFx('S9')
  const rLwS = await sender(lwS, ['wake', 'a']), rLwOther = await sender(lwOther, ['wake', 'a'])
  assert.equal(landedReady(lwS, LW_READ), true, show(lwS, rLwS))
  assert.equal(landedReady(lwOther, LW_READ), true, show(lwOther, rLwOther))
  assert.equal(rLwS.code, 0)
  assert.equal(typed(lwS).length, 0, show(lwS, rLwS))
  assert.match(rLwS.out, /^dctr-send: a warned line names S: nothing typed$/m)
  assert.equal(WOKE.test(rLwS.out), false)
  assert.equal(fs.readFileSync(path.join(lwS.run, 'held/a', HELD), 'utf8'), 'probe message')
  assert.deepEqual(pendingOf(lwS), [HELD])
  assert.equal(rLwOther.code, 0)
  assert.deepEqual(typed(lwOther), nudged())
  assert.equal(WOKE.test(rLwOther.out), true, rLwOther.out)
  assert.deepEqual(pendingOf(lwOther), [])
})

test('clause 2z6: wake on a warned session that has not handed off, its pane working throughout: exit 0, one pane read, then the warned line, nothing typed and no woke or give-up line, the held message and its pending marker kept (E15-D277)', async () => {
  // E15-D277 on a pane that never reads ready: the warned line is in the record from the start, so wake refuses on its
  // first reading rather than wait out the give-up and print a give-up line.
  const wBusy = warnedFx(true)
  setShim(wBusy, { panes: { [PANE]: { status: 'working', session: 'S', busy: 0 } } })
  const r = await sender(wBusy, ['wake', 'a'])
  const busyGets = shimLog(wBusy).filter((e) => e.argv[0] === 'pane' && e.argv[1] === 'get').length
  assert.equal(r.code, 0, show(wBusy, r))
  assert.equal(busyGets, 1, `${busyGets} pane reads; ${show(wBusy, r)}`)
  assert.equal(typed(wBusy).length, 0)
  assert.match(r.out, /^dctr-send: a warned line names S: nothing typed$/m)
  assert.equal(WOKE.test(r.out), false)
  assert.doesNotMatch(r.out, /never read ready|could not be read/)
  assert.equal(fs.readFileSync(path.join(wBusy.run, 'held/a', HELD), 'utf8'), 'probe message')
  assert.deepEqual(pendingOf(wBusy), [HELD])
})

// E15-D277 on the three-line plan: the session the /clear started is warned in its resumed turn, while wake waits for
// the nudge's ready reading. Each typing call leaves the pane working for two reads: reads one and two precede /clear,
// three to five follow it, and six to eight follow the resume line's typing call. The shim appends the warned line
// while it handles read eight, before it replies idle, so the sender can see it only in a record read after the
// nudge's ready reading returns.
// The line names that new session, or, in the twin, another one.
const RW_READ = 8
const resumedWarnFx = (named) => {
  const fx = fixture({ laneRecord: '- State: Open\n- auto-cycle: warned S 20%\n', shim: { busyAfterType: 2, clearSession: 'S-next' } })
  handed(fx, { latch: ['S'], warnedAt: H - 60000, handoffAt: H, session: 'S', transcript: clean })
  write(path.join(fx.run, 'held/a', HELD), 'probe message'); write(path.join(fx.run, 'pending/a', HELD), '')
  setShim(fx, { events: [{ n: RW_READ, file: fx.record, line: `- auto-cycle: warned ${named} 20%` }] })
  return fx
}
// In the sender's own run: the read carrying the warned line comes after the resume line's typing call, reads ready,
// and is the last pane read, with the nudge, where one is typed, after it.
const rwLanded = (fx) => { const log = shimLog(fx), ev = log.findIndex((e) => e.event === RW_READ), rs = log.findIndex((e) => e.typed?.text === RESUME_LINE); return rs >= 0 && ev > rs && landedReady(fx, RW_READ) }
test('clause 2z7: a handed-off wake whose new session is warned while wake waits for the nudge\'s ready reading, on the pane read after the resume line is typed that returns ready: exit 0, /clear and the resume line typed once each, a line naming the warned session and the nudge not typed, no woke line, the held message and its pending marker kept; the twin whose late line names another session exits 0, types all three, prints woke and its marker is removed (E15-D277)', async () => {
  const rwNew = resumedWarnFx('S-next'), rwOther = resumedWarnFx('S-other')
  const rRwNew = await sender(rwNew, ['wake', 'a']), rRwOther = await sender(rwOther, ['wake', 'a'])
  assert.equal(rwLanded(rwNew), true, show(rwNew, rRwNew))
  assert.equal(rwLanded(rwOther), true, show(rwOther, rRwOther))
  assert.equal(rRwNew.code, 0)
  assert.deepEqual(typed(rwNew), [`${PANE}|/clear`, `${PANE}|${RESUME_LINE}`])
  assert.equal(WOKE.test(rRwNew.out), false)
  assert.ok(rRwNew.out.split('\n').includes(`dctr-send: a warned line names S-next: ${NUDGE} not typed`), rRwNew.out)
  assert.equal(fs.readFileSync(path.join(rwNew.run, 'held/a', HELD), 'utf8'), 'probe message')
  assert.deepEqual(pendingOf(rwNew), [HELD])
  assert.equal(rRwOther.code, 0)
  assert.deepEqual(typed(rwOther), THREE)
  assert.equal(WOKE.test(rRwOther.out), true, rRwOther.out)
  assert.deepEqual(pendingOf(rwOther), [])
})

// ---------------------------------------------------------------- clause 3: the fixtures carry it

const shimRun = (fx, ...a) => sp(path.join(fx.bin, 'herdr'), a, { encoding: 'utf8' })
const getPane = (fx, pane = PANE) => JSON.parse(shimRun(fx, 'pane', 'get', pane).stdout).result.pane

test('clause 3a: without the sender, the race shim appends the warned line on its first pane read, exit 0, naming the session that read reports', () => {
  const probe = fixture()
  setShim(probe, { onFirstRead: { file: probe.record, line: '- auto-cycle: warned S 20%' } })
  const r1 = shimRun(probe, 'pane', 'get', PANE)
  assert.equal(r1.status, 0, r1.stdout)
  assert.notEqual(sessionWarned(parseRecord(fs.readFileSync(probe.record, 'utf8')).entries, JSON.parse(r1.stdout).result.pane.agent_session.value), null)
})

test('clause 3b: without the sender, the failing shim exits 1 on pane get, the empty one prints {}, and the woken lane.log\'s latest create line names w1:p1 after one naming w9:p9 and before a reset line', () => {
  const failFx = fixture({ shim: { paneGet: 'fail' } }), emptyFx = fixture({ shim: { paneGet: 'empty' } })
  // Read after the probes, once per conjunct, as the old clause read it.
  const log = () => fs.readFileSync(path.join(woken.run, 'lane.log'), 'utf8')
  assert.equal(shimRun(failFx, 'pane', 'get', PANE).status, 1)
  assert.equal(shimRun(emptyFx, 'pane', 'get', PANE).stdout.trim(), '{}')
  assert.equal(laneOf(log(), 'a')?.pane, PANE)
  assert.match(log(), /w9:p9/)
  assert.match(log().trim().split('\n').at(-1), / reset a /)
})

test('clause 3c: without the sender, a claim whose pid has exited is not held, one with a live pid is, and the claim given as except never counts', () => {
  const claimProof = fixture()
  const deadPid = sp('true', []).pid
  at(claimProof, () => write(path.join(autoCycleDir(), 'dead.claim'), JSON.stringify({ pid: deadPid, pane: PANE })))
  const deadHeld = at(claimProof, () => paneClaimHeld(PANE))
  at(claimProof, () => write(path.join(autoCycleDir(), 'live.claim'), JSON.stringify({ pid: process.pid, pane: PANE })))
  assert.equal(deadHeld, false)
  assert.equal(at(claimProof, () => paneClaimHeld(PANE)), true)
  assert.equal(at(claimProof, () => paneClaimHeld(PANE, path.join(autoCycleDir(), 'live.claim'))), false)
})

const turns = (fx) => { const r = transcriptEntries(fs.readFileSync(path.join(fx.dir, 'transcript.jsonl'), 'utf8')); return r && r.entries.filter((e) => e.type === 'user' && !e.isMeta && !JSON.stringify(e.message?.content ?? '').includes('tool_result') && Date.parse(e.timestamp) >= H) }
test('clause 3d: without the sender, the handed fixture\'s handoff landed after its warning and its transcript holds no turn start after it; each unhanded fixture carries its one defect', () => {
  const [u1, u2, u3, u4, u5, u6, u7] = unhandedFx.map(([, fx]) => fx)
  assert.equal(handoffLanded({ handoffPath: handedFx.handoff, memoryPath: memory(handedFx), warnedAt: latchOf(handedFx, 'S') }), true)
  assert.equal(turns(handedFx)?.length, 0)
  assert.equal(handoffLanded({ handoffPath: u1.handoff, memoryPath: memory(u1), warnedAt: latchOf(u1, 'S') }), false)
  assert.equal(sessionWarned(parseRecord(fs.readFileSync(u2.record, 'utf8')).entries, 'S2'), null)
  assert.equal(handoffLanded({ handoffPath: u2.handoff, memoryPath: memory(u2), warnedAt: latchOf(u2, 'S1') }), true)
  assert.equal(pauseCode(parseRecord(fs.readFileSync(u3.record, 'utf8')).entries.find((e) => e.sub === 'paused')?.reason), 'R16')
  assert.equal(pauseCode(parseRecord(fs.readFileSync(u4.record, 'utf8')).entries.find((e) => e.sub === 'paused')?.reason), 'R17')
  assert.equal(turns(u4)?.length, 1)
  assert.equal(turns(u5)?.length, 1)
  assert.equal(turns(u6), null)
  assert.equal(at(u7, () => JSON.parse(fs.readFileSync(restoreFile(PANE), 'utf8')).session_id), 'OTHER')
})

test('clause 3e: without the sender, the never-ready fixture\'s shim reads the pane working, on a session warned and handed off as the handed one is', () => {
  assert.equal(getPane(slow).agent_status, 'working')
  assert.equal(handoffLanded({ handoffPath: slow.handoff, memoryPath: memory(slow), warnedAt: latchOf(slow, 'S') }), true)
})

test('clause 3f: without the sender, the torn claim does not parse, and the claim directory set write-only cannot be listed', () => {
  assert.throws(() => JSON.parse(at(corrupt, () => fs.readFileSync(path.join(autoCycleDir(), 'torn.claim'), 'utf8'))), SyntaxError)
  fs.chmodSync(unlistedDir, 0o300)
  try { assert.throws(() => fs.readdirSync(unlistedDir), { code: 'EACCES' }) } finally { fs.chmodSync(unlistedDir, 0o700) }
})

test('clause 3g: without the sender, the shim changes the reported session, or appends its line, on the second pane read and not the first, the busy fixtures of clause 2p read working on their first three reads, and the slow shim takes 6 s over a read', () => {
  const evProof = fixture({ shim: { events: [{ n: 2, session: 'S2' }] } }), rProof = fixture({ shim: { events: [] } })
  setShim(rProof, { events: [{ n: 2, file: rProof.record, line: R16 }] })
  const sessions = [1, 2].map(() => getPane(evProof).agent_session.value)
  shimRun(rProof, 'pane', 'get', PANE); const r16Before = fs.readFileSync(rProof.record, 'utf8'); shimRun(rProof, 'pane', 'get', PANE)
  const t0 = Date.now(); shimRun(slowShim, 'pane', 'get', PANE); const slowTook = Date.now() - t0
  assert.deepEqual(sessions, ['S', 'S2'])
  assert.equal(r16Before.includes(R16), false)
  assert.equal(pauseCode(parseRecord(fs.readFileSync(rProof.record, 'utf8')).entries.find((e) => e.sub === 'paused')?.reason), 'R16')
  for (const [label, fx] of rows(duringFx)) assert.deepEqual(shimLog(fx).filter((e) => e.argv[1] === 'get').slice(0, 3).map((e) => e.status), ['working', 'working', 'working'], label)
  assert.ok(slowTook >= 6000, `${slowTook} ms`)
})

test('clause 3h: without the sender, the late shim reads working until its time, idle after it, and working again after a typed line', () => {
  const lateShim = fixture({ shim: { busyAfterTypeMs: 3000 } })
  setShim(lateShim, { panes: { [PANE]: { status: 'idle', session: 'S', busy: 0, busyUntil: Date.now() + 1500 } } })
  const lateStatus = () => getPane(lateShim).agent_status
  const lateBefore = lateStatus(); sleep(1600); const lateAfter = lateStatus(); shimRun(lateShim, 'pane', 'run', PANE, 'x'); const lateTyped = lateStatus()
  assert.equal(lateBefore, 'working')
  assert.equal(lateAfter, 'idle')
  assert.equal(lateTyped, 'working')
})

test('clause 3j: without the sender, the slow git shim is still running after 1.5 s, and the slow-git fixture is handed off as the handed one is with the real git', () => {
  // The timeout is what this test asserts; spawnSync reports it in error rather than throwing.
  const gitProbe = spawnSync(path.join(slowGitBin, 'git'), ['--version'], { timeout: 1500, killSignal: 'SIGKILL' })
  assert.equal(gitProbe.error?.code, 'ETIMEDOUT')
  assert.equal(handoffLanded({ handoffPath: slowGit.handoff, memoryPath: memory(slowGit), warnedAt: latchOf(slowGit, 'S') }), true)
})

test('clause 3k: without the sender, the slow-reply shim exits 0, logs the line as typed and returns only after 1 s', () => {
  const nearShim = fixture({ shim: { runDelayMs: 1000 } })
  const nt0 = Date.now(); const nearRun = shimRun(nearShim, 'pane', 'run', PANE, 'x'); const nearTook = Date.now() - nt0
  assert.equal(nearRun.status, 0)
  assert.ok(nearTook >= 1000, `${nearTook} ms`)
  assert.equal(typed(nearShim).length, 1)
})

// No .git entry on the path from a file's directory up, read lexically as the path is written.
const outside = (f) => { for (let d = path.dirname(f); ; d = path.dirname(d)) { try { fs.lstatSync(path.join(d, '.git')); return false } catch {} if (path.dirname(d) === d) return true } }
// A class row's git shim run in the lane with the arguments a proof gives it; spawnSync reports a timeout in error rather
// than throwing, which a "times out" row's proof asserts.
const gitOf = (fx, args) => spawnSync(path.join(fx.gitBin, 'git'), ['-C', fx.lane, ...args], { encoding: 'utf8', timeout: 1500, killSignal: 'SIGKILL' })
const SUBARGS = { 'rev-parse': ['rev-parse', '--is-inside-work-tree'], 'check-ignore': ['check-ignore', '-q', 'docs/handoffs/h.md'], 'ls-files': ['ls-files', '--error-unmatch', '--', 'docs/handoffs/h.md'], log: ['log', '-1', '--format=%ct', '--', 'docs/handoffs/h.md'], status: ['status', '--porcelain'] }
const rg = (args, opts = {}) => sp(realGit, args, { encoding: 'utf8', ...opts })
// Every change git sees in a repository, untracked files listed whatever its config, and whether a path is tracked there.
const stAll = (cwd) => rg(['-C', cwd, 'status', '--porcelain', '--untracked-files=all']).stdout
const tracked = (cwd, p) => rg(['-C', cwd, 'ls-files', '--error-unmatch', p]).status === 0
const repoOnlyEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: '/dev/null' }

test('clause 3l: without the sender, each class row carries its one defect (GIT_DIR naming nothing makes git print the phrase with a path, the removed-gitdir row\'s .git a file naming a gitdir that does not exist, which git refuses, the GIT_DIR rows\' handoff uncommitted in the lane, and clean against the other repository), the ceiling row\'s git prints the whole no-repository message inside the lane with the handoff uncommitted, the HEAD row\'s .git a directory without HEAD that git rejects, the nested HEAD row\'s git answering from the enclosing repository with the handoff committed and clean, the ceiling control\'s git printing the whole no-repository message from the handoff\'s directory and its shim printing it at the toplevel only under the ceiling, the no-repository lane has no .git above it, the boundary control\'s .git is in place and its shim prints the stop real git prints at /dev unless GIT_DISCOVERY_ACROSS_FILESYSTEM is set, each symlink row\'s lane path has no .git above it while the handoff\'s physical directory sits in a repository where it is modified, the GIT_CONFIG row\'s handoff untracked and ignored only under the inherited entry, the memory-link row\'s memory file a link git calls clean to a file it calls modified, the file-link row\'s lane path has no .git above it while its handoff is a link to a file modified in its repository, each user-rule row\'s handoff untracked, ignored under that user\'s HOME and not under the repository\'s rules alone, the repository-ignore control\'s handoff untracked and ignored by the repository\'s rules alone, the file-link control\'s handoff a link into its own repository with link, target and memory file tracked and clean, each outside-link row\'s handoff a link tracked in the lane to a file with no .git above it, with only the memory file modified or only the link retargeted, the second-repository memory row\'s link and handoff clean in the lane and the file it reaches modified in its own repository, the closed-directory row\'s memory link clean while its target is modified and its real path refused with EACCES, the missing-target row\'s memory link tracked and clean while its real path is refused with ENOENT, each outside-link control\'s link tracked in a clean lane to a file with no .git above it, the docs-link row\'s lane calling its docs link modified while both repositories it has named hold the handoff committed and clean, the docs-link control\'s lane tracking docs as a clean link to a repository holding the handoff committed and clean, each chain row\'s links each a link, the lane and the last repository clean with every file tracked and only the middle repository calling its link modified, the chain control\'s links and files all tracked in clean repositories, the untracked-link row\'s plain status empty while one listing every untracked file names the link, neither tracked nor ignored, the retargeted memory row\'s lane calling only its tracked memory link modified, which reaches a file with no .git above it, the linked control\'s lane path has no .git above it and its repository is clean with both files tracked, and the control\'s handoff is tracked and committed after the warning as its shim reads it, and landed as handoffLanded reads it with the git on the test\'s PATH, with no turn since', () => {
  rows(SUBARGS)
  for (const [label, fx] of rows(classFxs)) {
    const m = /^(the \w+(?: file)?) (absent|empty|unreadable)$/.exec(label)
    if (m) {
      const key = { 'the restore file': 'restore', 'the transcript': 'transcript', 'the latch': 'latch', 'the record': 'record' }[m[1]], f = fx[key]
      if (m[2] === 'absent') assert.equal(fs.existsSync(f), false, label)
      else if (m[2] === 'empty') assert.equal(fs.statSync(f).size, 0, label)
      else assert.throws(() => fs.readFileSync(f), { code: 'EACCES' }, label)
    } else if (label === 'git absent') {
      // The spawn's failure is what this row asserts.
      assert.equal(spawnSync('git', ['--version'], { env: { PATH: fx.path }, ...LIMIT }).error?.code, 'ENOENT', label)
    } else if (label === 'GIT_DIR names nothing') {
      const r = rg(['-C', fx.lane, ...SUBARGS['rev-parse']], { env: { ...process.env, LC_ALL: 'C', GIT_DIR: '/dev/null' } })
      assert.equal(r.status, 128, label)
      assert.equal(r.stderr.trim(), "fatal: not a git repository: '/dev/null'", label)
      assert.notEqual(gitOf(fx, ['status', '--porcelain', '--', 'docs/handoffs/h.md']).stdout.trim(), '', label)
    } else if (label === 'GIT_DIR names another repository') {
      const r = rg(['-C', path.dirname(fx.handoff), 'status', '--porcelain', '--', fx.handoff, memory(fx)], { env: { ...process.env, ...fx.env } })
      assert.equal(r.status, 0, label)
      assert.equal(r.stdout, '', label)
      assert.notEqual(gitOf(fx, ['status', '--porcelain', '--', 'docs/handoffs/h.md']).stdout.trim(), '', label)
    } else if (label === 'a gitfile names a removed gitdir') {
      const r = rg(['-C', fx.lane, ...SUBARGS['rev-parse']], { env: { ...process.env, LC_ALL: 'C' } })
      // git's wording for this refusal differs between versions, so the fixture is proved by its own shape and git's exit.
      assert.equal(r.status, 128, label)
      assert.equal(r.stderr.includes('parent directories'), false, label)
      assert.equal(fs.statSync(path.join(fx.lane, '.git')).isFile(), true, label)
      assert.equal(fs.readFileSync(path.join(fx.lane, '.git'), 'utf8'), `gitdir: ${fx.gitdir}\n`, label)
      assert.equal(fs.existsSync(fx.gitdir), false, label)
    } else if (label === 'GIT_CEILING_DIRECTORIES at the repository root') {
      const r = rg(['-C', path.dirname(fx.handoff), ...SUBARGS['rev-parse']], { env: { ...process.env, LC_ALL: 'C', ...fx.env } })
      assert.equal(r.status, 128, label)
      assert.equal(r.stderr.trim(), 'fatal: not a git repository (or any of the parent directories): .git', label)
      assert.notEqual(gitOf(fx, ['status', '--porcelain', '--', 'docs/handoffs/h.md']).stdout.trim(), '', label)
    } else if (label === 'a .git directory missing HEAD') {
      const r = rg(['-C', fx.lane, ...SUBARGS['rev-parse']], { env: { ...process.env, LC_ALL: 'C' } })
      assert.equal(r.status, 128, label)
      assert.equal(fs.statSync(path.join(fx.lane, '.git')).isDirectory(), true, label)
      assert.equal(fs.existsSync(path.join(fx.lane, '.git', 'HEAD')), false, label)
    } else if (label === 'a .git missing HEAD inside a repository holding the handoff clean') {
      const env = { ...process.env, LC_ALL: 'C' }, cwd = path.dirname(fx.handoff)
      const top = rg(['-C', cwd, 'rev-parse', '--show-toplevel'], { env }), st = rg(['-C', cwd, 'status', '--porcelain', '--', fx.handoff, memory(fx)], { env })
      assert.equal(fs.existsSync(path.join(fx.lane, '.git', 'HEAD')), false, label)
      assert.equal(top.status, 0, label)
      assert.equal(top.stdout.trim(), fs.realpathSync(fx.dir), label)
      assert.equal(st.status, 0, label)
      assert.equal(st.stdout, '', label)
      assert.equal(rg(['-C', fx.dir, 'ls-files', '--error-unmatch', fx.handoff], { env }).status, 0, label)
    } else if (/^a handoff reached through a symlinked (docs directory|lane path)/.test(label)) {
      // The lane's own path has no .git above it, the handoff's physical directory does, and there the handoff is modified.
      const st = rg(['-C', fx.repo, 'status', '--porcelain'], { env: { ...process.env, LC_ALL: 'C' } })
      assert.equal(outside(fx.handoff), true, label)
      assert.equal(fs.existsSync(path.join(fx.repo, '.git', 'HEAD')), true, label)
      assert.ok(fs.realpathSync(path.dirname(fx.handoff)).startsWith(fs.realpathSync(fx.repo) + path.sep), label)
      assert.equal(st.status, 0, label)
      assert.match(st.stdout, / M (lane\/)?docs\/handoffs\/h\.md/, label)
    } else if (label === 'an inherited GIT_CONFIG_* excludesFile ignoring the untracked handoff') {
      const ci = (env) => rg(['-C', fx.lane, ...SUBARGS['check-ignore']], { env: { ...process.env, ...env } }).status
      assert.equal(ci(fx.env), 0, label)
      assert.equal(ci({}), 1, label)
      assert.notEqual(rg(['-C', fx.lane, 'ls-files', '--error-unmatch', 'docs/handoffs/h.md']).status, 0, label)
    } else if (label === 'a handoff file that is a link into a repository where it is uncommitted') {
      // The lane path has no .git above it, the handoff is a link, and the file it reaches is modified in its repository.
      const st = rg(['-C', fx.repo, 'status', '--porcelain'], { env: { ...process.env, LC_ALL: 'C' } })
      assert.equal(outside(fx.handoff), true, label)
      assert.equal(fs.lstatSync(fx.handoff).isSymbolicLink(), true, label)
      assert.equal(fs.realpathSync(fx.handoff), fs.realpathSync(path.join(fx.repo, 'docs/handoffs/h.md')), label)
      assert.equal(st.status, 0, label)
      assert.match(st.stdout, / M docs\/handoffs\/h\.md/, label)
    } else if (label === 'a memory file that is a link to a file modified in the handoff\'s repository') {
      // git calls the link clean and the file it reaches modified.
      const st = (p) => rg(['-C', fx.lane, 'status', '--porcelain', '--', p])
      assert.equal(fs.lstatSync(memory(fx)).isSymbolicLink(), true, label)
      assert.equal(st('SESSION_MEMORY.md').stdout, '', label)
      assert.match(st('docs/store/m.md').stdout, / M docs\/store\/m\.md/, label)
      assert.equal(st('docs/handoffs/h.md').stdout, '', label)
    } else if (/^a handoff committed as a link to a file outside every repository/.test(label)) {
      // The handoff is a link tracked in the lane, the file it reaches has no .git above it, and git sees only the one change the row makes.
      const st = (p) => rg(['-C', fx.lane, 'status', '--porcelain', '--', p]).stdout
      const target = fs.realpathSync(fx.handoff), retargeted = label.endsWith('the link retargeted and uncommitted')
      assert.equal(fs.lstatSync(fx.handoff).isSymbolicLink(), true, label)
      assert.equal(outside(target), true, label)
      assert.equal(rg(['-C', fx.lane, 'ls-files', '--error-unmatch', 'docs/handoffs/h.md']).status, 0, label)
      if (retargeted) {
        assert.match(st('docs/handoffs/h.md'), / M docs\/handoffs\/h\.md/, label)
        assert.equal(st('SESSION_MEMORY.md'), '', label)
        assert.equal(path.basename(target), 'h2.md', label)
      } else {
        assert.equal(st('docs/handoffs/h.md'), '', label)
        assert.match(st('SESSION_MEMORY.md'), / M SESSION_MEMORY\.md/, label)
      }
    } else if (label === 'a docs directory committed in the lane as a link to a second repository, retargeted and uncommitted') {
      // The lane calls its docs link modified, and both repositories the link has named hold the handoff committed and clean.
      const st = (cwd) => rg(['-C', cwd, 'status', '--porcelain']).stdout
      assert.equal(fs.lstatSync(path.join(fx.lane, 'docs')).isSymbolicLink(), true, label)
      assert.equal(fs.realpathSync(fx.handoff), fs.realpathSync(path.join(fx.repoC, 'docs/handoffs/h.md')), label)
      assert.match(st(fx.lane), /^ M docs$/m, label)
      assert.equal(st(fx.repoB), '', label)
      assert.equal(st(fx.repoC), '', label)
      assert.equal(rg(['-C', fx.repoC, 'ls-files', '--error-unmatch', 'docs/handoffs/h.md']).status, 0, label)
    } else if (label === 'a memory file that is a link to a file modified in a second repository') {
      // The lane calls the link and the handoff clean, and the second repository calls the file it reaches modified.
      const st = (cwd, p) => rg(['-C', cwd, 'status', '--porcelain', '--', p]).stdout
      assert.equal(fs.lstatSync(memory(fx)).isSymbolicLink(), true, label)
      assert.equal(fs.realpathSync(memory(fx)), fs.realpathSync(path.join(fx.repo2, 'm.md')), label)
      assert.equal(st(fx.lane, 'SESSION_MEMORY.md'), '', label)
      assert.equal(st(fx.lane, 'docs/handoffs/h.md'), '', label)
      assert.match(st(fx.repo2, 'm.md'), / M m\.md/, label)
    } else if (/ignoring the untracked handoff, the session under GIT_CONFIG_GLOBAL|default git\/ignore under XDG_CONFIG_HOME/.test(label)) {
      // Ignored by the user's rule as git reads it under HOME alone, and not ignored once only the repository's rules count.
      const ci = (env) => rg(['-C', fx.lane, ...SUBARGS['check-ignore']], { env: { ...process.env, XDG_CONFIG_HOME: undefined, GIT_CONFIG_GLOBAL: undefined, ...env } }).status
      const session = ci(fx.env), userRule = ci({ HOME: fx.home, XDG_CONFIG_HOME: fx.env.XDG_CONFIG_HOME }), repoOnly = ci({ HOME: fx.home, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: '/dev/null' })
      assert.equal(userRule, 0, label)
      assert.equal(repoOnly, 1, label)
      assert.equal(session, fx.env.GIT_CONFIG_GLOBAL ? 1 : 0, label)
      assert.notEqual(rg(['-C', fx.lane, 'ls-files', '--error-unmatch', 'docs/handoffs/h.md']).status, 0, label)
    } else if (/reached through a chain of committed links whose middle link is retargeted/.test(label)) {
      // Each link in the chain is a link, the lane and repoC are clean with every file tracked, and repoB alone calls its link modified.
      assert.equal(fs.lstatSync(fx.chained).isSymbolicLink(), true, label)
      assert.equal(fs.readlinkSync(fx.chained), path.join(fx.b, 'f.md'), label)
      assert.equal(fs.lstatSync(path.join(fx.b, 'f.md')).isSymbolicLink(), true, label)
      assert.equal(fs.realpathSync(fx.chained), fs.realpathSync(path.join(fx.c, 'f2.md')), label)
      assert.equal(stAll(fx.lane), '', label)
      assert.equal(stAll(fx.b), ' M f.md\n', label)
      assert.equal(stAll(fx.c), '', label)
      assert.equal(tracked(fx.lane, path.relative(fx.lane, fx.chained)), true, label)
      assert.equal(tracked(fx.b, 'f.md'), true, label)
      assert.equal(tracked(fx.c, 'f1.md'), true, label)
      assert.equal(tracked(fx.c, 'f2.md'), true, label)
    } else if (label === 'an untracked, non-ignored handoff link hidden by the repository\'s own status.showUntrackedFiles=no') {
      // A plain status is empty, one asked for every untracked file names the link, which is neither tracked nor ignored, and the file it reaches is committed and clean.
      const plain = rg(['-C', fx.lane, 'status', '--porcelain'])
      assert.equal(fs.lstatSync(fx.handoff).isSymbolicLink(), true, label)
      assert.equal(plain.status, 0, label)
      assert.equal(plain.stdout, '', label)
      assert.equal(stAll(fx.lane), '?? docs/handoffs/h.md\n', label)
      assert.equal(tracked(fx.lane, 'docs/handoffs/h.md'), false, label)
      assert.equal(rg(['-C', fx.lane, ...SUBARGS['check-ignore']], { env: repoOnlyEnv }).status, 1, label)
      assert.equal(fs.realpathSync(fx.handoff), fs.realpathSync(path.join(fx.c, 'h.md')), label)
      assert.equal(tracked(fx.c, 'h.md'), true, label)
      assert.equal(stAll(fx.c), '', label)
    } else if (label === 'a memory file committed in the lane as a link to a file outside every repository, retargeted and uncommitted') {
      // The lane calls the tracked memory link modified and nothing else, and the file it now reaches has no .git above it.
      assert.equal(fs.lstatSync(memory(fx)).isSymbolicLink(), true, label)
      assert.equal(tracked(fx.lane, 'SESSION_MEMORY.md'), true, label)
      assert.equal(stAll(fx.lane), ' M SESSION_MEMORY.md\n', label)
      assert.equal(fs.realpathSync(memory(fx)), fs.realpathSync(path.join(fx.out, 'm2.md')), label)
      assert.equal(outside(fs.realpathSync(memory(fx))), true, label)
    } else if (/under an ident attribute|swapped for a/.test(label)) {
      // The index entry carries its bit and a plain status is empty, while a copy of the lane with the bit cleared calls
      // the handoff modified. The ident row's working bytes differ from HEAD's and clean back to them through the filter;
      // each swap row's working type differs from HEAD's while its bytes or target equal HEAD's content.
      const g = (cwd, ...a) => rg(['-C', cwd, ...a]).stdout
      const bit = /skip-worktree/.test(label) ? 'skip-worktree' : 'assume-unchanged', copy = path.join(fx.dir, 'unbit')
      fs.cpSync(fx.lane, copy, { recursive: true, verbatimSymlinks: true }); g(copy, 'update-index', `--no-${bit}`, '--', 'docs/handoffs/h.md')
      const link = fs.lstatSync(fx.handoff).isSymbolicLink(), work = link ? fs.readlinkSync(fx.handoff) : fs.readFileSync(fx.handoff, 'utf8'), head = g(fx.lane, 'show', 'HEAD:docs/handoffs/h.md')
      const mode = g(fx.lane, 'ls-tree', 'HEAD', '--', 'docs/handoffs/h.md').split(' ')[0]
      assert.equal(g(fx.lane, 'status', '--porcelain'), '', label)
      assert.equal(g(fx.lane, 'ls-files', '-v', '--', 'docs/handoffs/h.md'), `${bit === 'skip-worktree' ? 'S' : 'h'} docs/handoffs/h.md\n`, label)
      assert.match(g(copy, 'status', '--porcelain'), /^ [MT] docs\/handoffs\/h\.md$/m, label)
      if (/ident/.test(label)) {
        assert.equal(link, false, label)
        assert.equal(mode, '100644', label)
        assert.notEqual(work, head, label)
        assert.ok(work.includes('$Id: unlanded arbitrary text $'), label)
        assert.equal(rg(['-C', fx.lane, 'hash-object', '--path=docs/handoffs/h.md', '--stdin'], { input: work }).stdout, g(fx.lane, 'rev-parse', 'HEAD:docs/handoffs/h.md'), label)
      } else {
        assert.equal(work, head, label)
        assert.equal(mode, link ? '100644' : '120000', label)
      }
    } else if (/^a committed handoff marked|core\.ignoreStat=true|committed as a link marked skip-worktree/.test(label)) {
      // A plain status is empty while the working content differs from HEAD's blob, the index entry carrying its bit or the repository its setting.
      const g = (...a) => rg(['-C', fx.lane, ...a], a[0] === 'hash-object' ? { input: fs.lstatSync(fx.handoff).isSymbolicLink() ? fs.readlinkSync(fx.handoff) : fs.readFileSync(fx.handoff) } : {}).stdout.trim()
      const tag = g('ls-files', '-v', '--', 'docs/handoffs/h.md')[0], link = /as a link/.test(label)
      assert.equal(g('status', '--porcelain'), '', label)
      assert.notEqual(g('hash-object', '--stdin'), g('rev-parse', 'HEAD:docs/handoffs/h.md'), label)
      assert.equal(fs.lstatSync(fx.handoff).isSymbolicLink(), link, label)
      if (/assume-unchanged/.test(label)) assert.equal(tag, 'h', label)
      else if (/skip-worktree/.test(label)) assert.equal(tag, 'S', label)
      else assert.equal(g('config', 'core.ignoreStat'), 'true', label)
    } else if (/named h\?\.md beside a tracked h1\.md/.test(label)) {
      // As a pathspec the name matches the tracked h1.md, as a literal it matches nothing; a plain status is empty, the link is not ignored, and the file it reaches is committed and clean.
      const ls = (...pre) => rg(['-C', fx.lane, ...pre, 'ls-files', '--error-unmatch', '--', 'docs/handoffs/h?.md'])
      const plain = rg(['-C', fx.lane, 'status', '--porcelain'])
      assert.equal(fs.lstatSync(fx.handoff).isSymbolicLink(), true, label)
      assert.equal(ls().status, 0, label)
      assert.equal(ls().stdout, 'docs/handoffs/h1.md\n', label)
      assert.equal(ls('--literal-pathspecs').status, 1, label)
      assert.equal(plain.status, 0, label)
      assert.equal(plain.stdout, '', label)
      assert.equal(rg(['-C', fx.lane, 'check-ignore', '-q', 'docs/handoffs/h?.md'], { env: repoOnlyEnv }).status, 1, label)
      assert.equal(tracked(fx.c, 'h.md'), true, label)
      assert.equal(stAll(fx.c), '', label)
      assert.ok(fs.readFileSync(memory(fx), 'utf8').includes('handoff: docs/handoffs/h?.md '), label)
    } else if (/untracked link named m\?\.md that reaches a tracked m1\.md/.test(label)) {
      // As a pathspec the link's name matches the tracked m1.md, as a literal nothing; repoC's plain status is empty, the link is not ignored, and the lane is clean with its memory link tracked.
      const ls = (...pre) => rg(['-C', fx.c, ...pre, 'ls-files', '--error-unmatch', '--', 'm?.md'])
      const plain = rg(['-C', fx.c, 'status', '--porcelain'])
      assert.equal(fs.readlinkSync(memory(fx)), path.join(fx.c, 'm?.md'), label)
      assert.equal(fs.lstatSync(path.join(fx.c, 'm?.md')).isSymbolicLink(), true, label)
      assert.equal(ls().stdout, 'm1.md\n', label)
      assert.equal(ls('--literal-pathspecs').status, 1, label)
      assert.equal(plain.status, 0, label)
      assert.equal(plain.stdout, '', label)
      assert.equal(rg(['-C', fx.c, 'check-ignore', '-q', 'm?.md'], { env: repoOnlyEnv }).status, 1, label)
      assert.equal(tracked(fx.lane, 'SESSION_MEMORY.md'), true, label)
      assert.equal(stAll(fx.lane), '', label)
      assert.equal(tracked(fx.c, 'm1.md'), true, label)
    } else if (/core\.fsmonitor hook that reports nothing changed$/.test(label)) {
      // Proved when the row was made, before any status with the monitor off: a plain status empty, the file differing
      // from HEAD's blob, its entry marked valid, and a copy's status with the monitor off naming it.
      assert.deepEqual(fx.monitorProof, [true, true, true, true], label)
    } else if (/rewritten at the same size and mtime/.test(label)) {
      // A plain status is empty while the handoff differs from HEAD's blob at HEAD's size, with the mtime git stored, and the same status under the default stat check names it.
      const g = (...a) => rg(['-C', fx.lane, ...a]).stdout.trim(), key = /checkStat/.test(label) ? ['core.checkStat', 'minimal'] : ['core.trustctime', 'false']
      assert.equal(g('status', '--porcelain'), '', label)
      assert.notEqual(g('hash-object', '--', 'docs/handoffs/h.md'), g('rev-parse', 'HEAD:docs/handoffs/h.md'), label)
      assert.equal(fs.statSync(fx.handoff).size, Number(g('cat-file', '-s', 'HEAD:docs/handoffs/h.md')), label)
      assert.equal(fs.statSync(fx.handoff, { bigint: true }).mtimeNs, fx.mtimeNs, label)
      assert.equal(g('config', key[0]), key[1], label)
      assert.equal(g('-c', `${key[0]}=${key[0] === 'core.checkStat' ? 'default' : 'true'}`, 'status', '--porcelain'), 'M docs/handoffs/h.md', label)
    } else {
      // The row's shim trips its own call and lets every other call handoffLanded makes through.
      const [, call, how] = /^git (.+) (fails|times out|prints nothing)$/.exec(label), r = gitOf(fx, GITCALLS[call])
      for (const c of Object.keys(GITCALLS).filter((c) => c !== call)) {
        const o = gitOf(fx, GITCALLS[c])
        assert.equal(o.error, undefined, `${label}: ${c}`)
        assert.notEqual(o.status, 128, `${label}: ${c}`)
        assert.doesNotMatch(o.stderr, /Input\/output error/, `${label}: ${c}`)
      }
      if (how === 'fails') { assert.equal(r.status, 128, label); assert.match(r.stderr, /Input\/output error/, label) }
      else if (how === 'times out') assert.equal(r.error?.code, 'ETIMEDOUT', label)
      else { assert.equal(r.status, 0, label); assert.equal(r.stdout, '', label) }
    }
  }
  assert.equal(outside(noRepoFx.handoff), true, CLEARS[1])
  // Under the ceiling the control's git prints the whole no-repository message from the handoff's directory, and its
  // shim prints that message at the toplevel too, while without the ceiling the shim reaches git's answer there.
  const underCeiling = rg(['-C', path.dirname(ceilingFx.handoff), ...SUBARGS['rev-parse']], { env: { ...process.env, LC_ALL: 'C', ...ceilingFx.env } })
  const shimCeil = (env) => sp(path.join(ceilingFx.gitBin, 'git'), ['-C', ceilingFx.lane, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: 5000, env: { ...process.env, GIT_CEILING_DIRECTORIES: '', ...env } })
  const shimCeilStop = shimCeil(ceilingFx.env), shimCeilClear = shimCeil({})
  assert.equal(underCeiling.status, 128, CLEARS[3])
  assert.equal(underCeiling.stderr.trim(), 'fatal: not a git repository (or any of the parent directories): .git', CLEARS[3])
  assert.equal(shimCeilStop.status, 128, CLEARS[3])
  assert.equal(shimCeilStop.stderr.trim(), underCeiling.stderr.trim(), CLEARS[3])
  assert.equal(shimCeilClear.status, 0, CLEARS[3])
  assert.equal(shimCeilClear.stdout.trim(), fs.realpathSync(ceilingFx.lane), CLEARS[3])
  assert.equal(handoffLanded({ handoffPath: ceilingFx.handoff, memoryPath: memory(ceilingFx), warnedAt: latchOf(ceilingFx, 'S') }), true, CLEARS[3])
  // The boundary control's .git is where the walk finds it, its shim prints the stop real git prints at a mount point,
  // first line, and only GIT_DISCOVERY_ACROSS_FILESYSTEM lets it through to git's answer.
  const shimRev = (env) => sp(path.join(boundaryFx.gitBin, 'git'), ['-C', path.dirname(boundaryFx.handoff), 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8', timeout: 5000, env: { ...process.env, GIT_DISCOVERY_ACROSS_FILESYSTEM: '', ...env } })
  const shimBoundary = shimRev({}), shimAcross = shimRev({ GIT_DISCOVERY_ACROSS_FILESYSTEM: '1' })
  const realBoundary = rg(['-C', '/dev', 'rev-parse', '--is-inside-work-tree'], { env: { ...process.env, LC_ALL: 'C' } })
  assert.equal(fs.existsSync(path.join(boundaryFx.lane, '.git', 'HEAD')), true, CLEARS[2])
  assert.equal(shimBoundary.status, 128, CLEARS[2])
  assert.equal(realBoundary.status, 128, CLEARS[2])
  assert.match(shimBoundary.stderr, /Stopping at filesystem boundary/, CLEARS[2])
  assert.ok(shimBoundary.stderr.split('\n')[0].startsWith('fatal: not a git repository (or any parent up to mount point '), CLEARS[2])
  assert.ok(realBoundary.stderr.split('\n')[0].startsWith('fatal: not a git repository (or any parent up to mount point '), CLEARS[2])
  assert.equal(shimAcross.status, 0, CLEARS[2])
  assert.equal(shimAcross.stdout.trim(), 'true', CLEARS[2])
  // The linked control: no .git above the lane path as written, and its repository holds the handoff and memory file committed and clean.
  const linkedSt = rg(['-C', linkedFx.repo, 'status', '--porcelain']), linkedLs = rg(['-C', linkedFx.repo, 'ls-files', 'lane/docs/handoffs/h.md', 'lane/SESSION_MEMORY.md'])
  assert.equal(outside(linkedFx.handoff), true, CLEARS[4])
  assert.equal(fs.lstatSync(linkedFx.lane).isSymbolicLink(), true, CLEARS[4])
  assert.equal(linkedSt.status, 0, CLEARS[4])
  assert.equal(linkedSt.stdout, '', CLEARS[4])
  assert.equal(linkedLs.stdout.trim().split('\n').length, 2, CLEARS[4])
  // The repository-ignore control: its own .gitignore ignores the untracked handoff with only the repository's rules read.
  assert.equal(rg(['-C', repoIgnoreFx.lane, ...SUBARGS['check-ignore']], { env: repoOnlyEnv }).status, 0, CLEARS[5])
  assert.notEqual(rg(['-C', repoIgnoreFx.lane, 'ls-files', '--error-unmatch', 'docs/handoffs/h.md'], { env: repoOnlyEnv }).status, 0, CLEARS[5])
  // The file-link control: the handoff is a link into the same repository, where the link, its target and the memory file are tracked and clean.
  const fileLinkSt = rg(['-C', fileLinkFx.lane, 'status', '--porcelain']), fileLinkLs = rg(['-C', fileLinkFx.lane, 'ls-files', 'docs/handoffs/h.md', 'docs/store/h.md', 'SESSION_MEMORY.md'])
  assert.equal(fs.lstatSync(fileLinkFx.handoff).isSymbolicLink(), true, CLEARS[6])
  assert.equal(fs.realpathSync(fileLinkFx.handoff), fs.realpathSync(path.join(fileLinkFx.lane, 'docs/store/h.md')), CLEARS[6])
  assert.equal(fileLinkSt.status, 0, CLEARS[6])
  assert.equal(fileLinkSt.stdout, '', CLEARS[6])
  assert.equal(fileLinkLs.stdout.trim().split('\n').length, 3, CLEARS[6])
  // The outside-link controls: the link is tracked in the lane, the file it reaches has no .git above it, and the lane is clean.
  for (const [i, fx, link] of [[7, outLinkFx, () => outLinkFx.handoff], [8, memOutFx, () => memory(memOutFx)]]) {
    const st = rg(['-C', fx.lane, 'status', '--porcelain']), ls = rg(['-C', fx.lane, 'ls-files', 'docs/handoffs/h.md', 'SESSION_MEMORY.md'])
    assert.equal(fs.lstatSync(link()).isSymbolicLink(), true, CLEARS[i])
    assert.equal(outside(fs.realpathSync(link())), true, CLEARS[i])
    assert.equal(st.status, 0, CLEARS[i])
    assert.equal(st.stdout, '', CLEARS[i])
    assert.equal(ls.stdout.trim().split('\n').length, 2, CLEARS[i])
  }
  // The docs-link control: the lane tracks docs as a link and is clean, and the repository it reaches holds the handoff committed and clean.
  {
    const st = (cwd) => rg(['-C', cwd, 'status', '--porcelain'])
    assert.equal(fs.lstatSync(path.join(docsLinkFx.lane, 'docs')).isSymbolicLink(), true, CLEARS[9])
    assert.equal(st(docsLinkFx.lane).stdout, '', CLEARS[9])
    assert.equal(st(docsLinkFx.repoB).stdout, '', CLEARS[9])
    assert.equal(st(docsLinkFx.lane).status, 0, CLEARS[9])
    assert.equal(rg(['-C', docsLinkFx.lane, 'ls-files', '--error-unmatch', 'docs']).status, 0, CLEARS[9])
    assert.equal(rg(['-C', docsLinkFx.repoB, 'ls-files', '--error-unmatch', 'docs/handoffs/h.md']).status, 0, CLEARS[9])
  }
  // The chain control: every link in both chains a link tracked where it lives, the files they reach tracked, and every repository clean.
  {
    const links = [[chainFx.lane, 'docs/handoffs/h.md'], [chainFx.lane, 'SESSION_MEMORY.md'], [chainFx.b, 'f.md'], [chainFx.mb, 'f.md']]
    for (const [d, p] of links) {
      assert.equal(fs.lstatSync(path.join(d, p)).isSymbolicLink(), true, `${CLEARS[10]}: ${p}`)
      assert.equal(tracked(d, p), true, `${CLEARS[10]}: ${p}`)
    }
    assert.equal(tracked(chainFx.c, 'f1.md'), true, CLEARS[10])
    assert.equal(tracked(chainFx.mc, 'f1.md'), true, CLEARS[10])
    assert.equal(fs.realpathSync(chainFx.handoff), fs.realpathSync(path.join(chainFx.c, 'f1.md')), CLEARS[10])
    assert.equal(fs.realpathSync(memory(chainFx)), fs.realpathSync(path.join(chainFx.mc, 'f1.md')), CLEARS[10])
    for (const d of [chainFx.lane, chainFx.b, chainFx.c, chainFx.mb, chainFx.mc]) assert.equal(stAll(d), '', `${CLEARS[10]}: ${d}`)
  }
  // The skip-worktree memory control: the memory file tagged S and differing from HEAD's blob under an empty status, the handoff's content HEAD's own.
  {
    const g = (...a) => rg(['-C', memSkipFx.lane, ...a]).stdout.trim()
    assert.equal(g('ls-files', '-v', '--', 'SESSION_MEMORY.md')[0], 'S', CLEARS[11])
    assert.notEqual(g('hash-object', '--', 'SESSION_MEMORY.md'), g('rev-parse', 'HEAD:SESSION_MEMORY.md'), CLEARS[11])
    assert.equal(g('status', '--porcelain'), '', CLEARS[11])
    assert.equal(g('hash-object', '--', 'docs/handoffs/h.md'), g('rev-parse', 'HEAD:docs/handoffs/h.md'), CLEARS[11])
    assert.equal(g('ls-files', '-v', '--', 'docs/handoffs/h.md')[0], 'H', CLEARS[11])
  }
  // The monitor control: the hook configured and every entry marked valid, a plain status empty, the handoff and memory file HEAD's own.
  // The stat control: both settings in the repository's config, a plain status empty, the handoff HEAD's own at the mtime git stored.
  {
    const g = (fx, ...a) => rg(['-C', fx.lane, ...a]).stdout.trim(), headOwn = (fx, rel) => g(fx, 'hash-object', '--', rel) === g(fx, 'rev-parse', `HEAD:${rel}`)
    assert.ok(g(monitorFx, 'config', 'core.fsmonitor').endsWith('fsmonitor.sh'), CLEARS[12])
    assert.equal(g(monitorFx, 'status', '--porcelain'), '', CLEARS[12])
    assert.equal(headOwn(monitorFx, 'docs/handoffs/h.md'), true, CLEARS[12])
    assert.equal(headOwn(monitorFx, 'SESSION_MEMORY.md'), true, CLEARS[12])
    assert.equal(g(monitorFx, 'ls-files', '-f', '--', 'docs/handoffs/h.md'), 'h docs/handoffs/h.md', CLEARS[12])
    assert.equal(g(statFx, 'config', 'core.checkStat'), 'minimal', CLEARS[13])
    assert.equal(g(statFx, 'config', 'core.trustctime'), 'false', CLEARS[13])
    assert.equal(g(statFx, 'status', '--porcelain'), '', CLEARS[13])
    assert.equal(headOwn(statFx, 'docs/handoffs/h.md'), true, CLEARS[13])
    assert.equal(headOwn(statFx, 'SESSION_MEMORY.md'), true, CLEARS[13])
    assert.equal(fs.statSync(statFx.handoff, { bigint: true }).mtimeNs, statFx.mtimeNs, CLEARS[13])
  }
  // The closed-directory row, read in clause 2w: the link clean and its target modified as git reads them, and its real path refused while the link itself is there.
  assert.equal(memAccProof.linkClean, true, JSON.stringify(memAccProof))
  assert.equal(memAccProof.targetModified, true, JSON.stringify(memAccProof))
  assert.equal(memAccProof.realpathFails, true, JSON.stringify(memAccProof))
  assert.equal(memAccProof.linkCleanDenied, true, JSON.stringify(memAccProof))
  // The missing-target row: the memory link tracked and clean as git reads it, and its real path refused with ENOENT while the link is there.
  // Resolved first, then the link checked, in the old clause's order.
  assert.throws(() => fs.realpathSync.native(memory(memGoneFx)), { code: 'ENOENT' }, 'missing memory target')
  assert.equal(fs.lstatSync(memory(memGoneFx)).isSymbolicLink(), true, 'missing memory target')
  assert.equal(tracked(memGoneFx.lane, 'SESSION_MEMORY.md'), true, 'missing memory target')
  assert.equal(stAll(memGoneFx.lane), '', 'missing memory target')
  const cg = (args) => gitOf(controlFx, args)
  assert.equal(cg(SUBARGS['rev-parse']).stdout.trim(), 'true', 'control')
  assert.equal(cg(SUBARGS['check-ignore']).status, 1, 'control')
  assert.ok(Number(cg(SUBARGS.log).stdout.trim()) > 0, 'control')
  assert.equal(handoffLanded({ handoffPath: controlFx.handoff, memoryPath: memory(controlFx), warnedAt: latchOf(controlFx, 'S') }), true, 'control')
  assert.equal(turns(controlFx)?.length, 0, 'control')
})

// The wake-all fixtures, read without the sender: the shim plays each pane as the clauses say, and the selection
// fixture's latest limit line per role and the events naming it are the ones the clause names.
test('clause 3x: without the sender, the failing pane exits 1 twice then reads idle, the empty one prints {}, the no-agent one names no session, a failing typing call exits 1; e\'s latest limit line is L6 while its woken names L5, b\'s and f\'s latest lines are named by woken and unwoken, c\'s latest is model, d has none', () => {
  const fx = wakeFx({ p: { failGets: 2 }, r: { empty: true }, x: { noAgent: true }, n: { typeFail: true } })
  const get = (pane) => shimRun(fx, 'pane', 'get', pane)
  const pg = [get(fx.pane.p), get(fx.pane.p), get(fx.pane.p)], rgr = get(fx.pane.r), xg = get(fx.pane.x)
  const nt = shimRun(fx, 'pane', 'run', fx.pane.n, 'x')
  const latest = (r) => fs.readFileSync(path.join(sel.run, 'limits.log'), 'utf8').split('\n').filter((l) => l.split(' ')[1] === r).at(-1)?.split(' ') ?? []
  const named = (w, r, l) => selEvents0.includes(` ${w} ${r} ${l}`)
  assert.equal(pg[0].status, 1)
  assert.equal(pg[1].status, 1)
  assert.equal(pg[2].status, 0)
  assert.equal(JSON.parse(pg[2].stdout).result.pane.agent_status, 'idle')
  assert.equal(rgr.stdout.trim(), '{}')
  assert.ok(!JSON.parse(xg.stdout).result.pane.agent_session, xg.stdout)
  assert.equal(nt.status, 1)
  assert.equal(latest('e')[0], L(6))
  assert.equal(named('woken', 'e', L(5)), true)
  assert.equal(named('woken', 'e', L(6)), false)
  assert.equal(named('woken', 'b', latest('b')[0]), true)
  assert.equal(named('unwoken', 'f', latest('f')[0]), true)
  assert.equal(latest('c')[2], 'model')
  assert.equal(latest('d').length, 0)
})

// L12, without the sender: the restart shim's /exit leaves no agent session and its --resume line brings the session
// back idle; exitIgnored keeps the session, resumeAs brings another, resumeFails none.
const PLAYS = [{}, { exitIgnored: true }, { resumeAs: 'S-other' }, { resumeFails: true }, { exitBare: true }]
test('clause 3x2: without the sender, the restart shim reads no agent after /exit and S-a idle after the --resume line; exitIgnored still reads S-a, resumeAs reads S-other, resumeFails no agent, exitBare working with no agent_session property at all, exitOdd unknown with session value 42; the unsafe fixture\'s pane reads idle on S-a;touch x; typeFailText fails the nudge alone; the swap fixture reads S-a three times and S-T on the fourth read', () => {
  const play = (shim) => {
    const fx = wakeFx({ a: { busy: 3 } }, { shim }), h = (...a) => shimRun(fx, ...a)
    const read = () => { const p = JSON.parse(h('pane', 'get', fx.pane.a).stdout).result.pane; return `${p.agent_status}:${p.agent_session?.value ?? '-'}` }
    const e = h('pane', 'run', fx.pane.a, '/exit'), afterExit = read(), s = h('pane', 'run', fx.pane.a, 'sh x --resume S-a')
    return [e.status, afterExit, s.status, read()]
  }
  const got = rows(PLAYS).map(play)
  const u = wakeFx({ a: { session: 'S-a;touch x' } }), uRead = getPane(u, u.pane.a)
  const nf = wakeFx({ a: {} }, { shim: { typeFailText: NUDGE } }), nfRun = (t) => shimRun(nf, 'pane', 'run', nf.pane.a, t).status
  const nfGot = [nfRun('/exit'), nfRun(NUDGE)]
  const raw = (shim) => { const fx = wakeFx({ a: {} }, { shim }); shimRun(fx, 'pane', 'run', fx.pane.a, '/exit'); return getPane(fx, fx.pane.a) }
  const bareRaw = raw({ exitBare: true }), oddRaw = raw({ exitOdd: true })
  const sw = wakeFx({ a: {} }, { shim: { events: [{ n: 4, session: 'S-T' }] } }), swGets = [1, 2, 3, 4].map(() => getPane(sw, sw.pane.a).agent_session.value)
  assert.deepEqual(got, [[0, 'unknown:-', 0, 'idle:S-a'], [0, 'working:S-a', 0, 'idle:S-a'], [0, 'unknown:-', 0, 'idle:S-other'], [0, 'unknown:-', 0, 'unknown:-'], [0, 'working:-', 0, 'idle:S-a']])
  assert.equal(uRead.agent_status, 'idle')
  assert.equal(uRead.agent_session.value, 'S-a;touch x')
  assert.deepEqual(nfGot, [0, 1])
  assert.deepEqual(swGets, ['S-a', 'S-a', 'S-a', 'S-T'])
  assert.equal(bareRaw.agent_status, 'working')
  assert.equal(Object.hasOwn(bareRaw, 'agent_session'), false)
  assert.equal(oddRaw.agent_status, 'unknown')
  assert.equal(oddRaw.agent_session?.value, 42)
})

test('clause 3y: without the sender, the shim answers a /clear with success and writes its line onto the lock; another line leaves the lock alone (WC2)', () => {
  const fx = wakeFx({ a: {} })
  const lk = path.join(fx.run, 'wake-all.lock'); write(lk, 'pid 1\nns -\ntoken \n')
  setShim(fx, { onType: { text: '/clear', file: lk, line: 'taken' } })
  const other = shimRun(fx, 'pane', 'run', fx.pane.a, 'hello')
  const beforeClear = fs.readFileSync(lk, 'utf8')
  const cleared = shimRun(fx, 'pane', 'run', fx.pane.a, '/clear')
  const afterClear = fs.readFileSync(lk, 'utf8')
  assert.equal(other.status, 0)
  assert.equal(beforeClear, 'pid 1\nns -\ntoken \n')
  assert.equal(cleared.status, 0)
  assert.notEqual(JSON.parse(cleared.stdout).result, undefined)
  assert.equal(afterClear, `${beforeClear}taken\n`)
})

test('clause 3m: without the sender, the busy pending fixture\'s pane reads working, its twin\'s idle, and the failing-nudge shim reads idle and exits 1 on its typing call (E15-D254)', () => {
  const b = fixture({ status: 'working' }), i = fixture(), f = fixture()
  setShim(f, { panes: { [PANE]: { status: 'idle', session: 'S', busy: 0, typeFail: true } } })
  const ft = shimRun(f, 'pane', 'run', PANE, NUDGE)
  assert.equal(getPane(b).agent_status, 'working')
  assert.equal(getPane(i).agent_status, 'idle')
  assert.equal(getPane(f).agent_status, 'idle')
  assert.equal(ft.status, 1)
})

test('clause 3m2: without the sender, 2y3\'s shim writes no marker on a pane read, and writes B.md under pending/a/ on the nudge\'s typing call, which succeeds (E15-D254)', () => {
  const r = fixture(), dir = path.join(r.run, 'pending', 'a')
  fs.mkdirSync(dir, { recursive: true })
  setShim(r, { onType: { text: NUDGE, file: path.join(dir, 'B.md'), line: '' } })
  const g = shimRun(r, 'pane', 'get', PANE), afterGet = fs.readdirSync(dir), t = shimRun(r, 'pane', 'run', PANE, NUDGE), afterType = fs.readdirSync(dir)
  assert.equal(g.status, 0)
  assert.deepEqual(afterGet, [])
  assert.equal(t.status, 0)
  assert.deepEqual(afterType, ['B.md'])
})

test('clause 3z: without the sender, the late-restore shim, after /clear, reads S-next idle at once while the restore file still names S, and names S-next there only on the third pane read (E15-D276)', () => {
  const fx = lateRestore(), rf = at(fx, () => restoreFile(PANE))
  const named = () => { try { return JSON.parse(fs.readFileSync(rf, 'utf8')).session_id } catch { return null } }
  const beforeClear = named(), c = shimRun(fx, 'pane', 'run', PANE, '/clear'), seen = []
  for (let i = 0; i < 3; i++) { const p = getPane(fx); seen.push([p.agent_session.value, p.agent_status, named()]) }
  assert.equal(beforeClear, 'S')
  assert.equal(c.status, 0)
  assert.deepEqual(seen, [['S-next', 'idle', 'S'], ['S-next', 'idle', 'S'], ['S-next', 'idle', 'S-next']])
})

test('clause 3z2: without the sender, the never shim, after /clear and five pane reads, has written no restore file (E15-D276)', () => {
  const nfx = fixture({ shim: { clearSession: 'S-next', restoreAfterGets: 1e9 } }), nrf = at(nfx, () => restoreFile(PANE))
  shimRun(nfx, 'pane', 'run', PANE, '/clear'); for (let i = 0; i < 5; i++) shimRun(nfx, 'pane', 'get', PANE)
  assert.equal(fs.existsSync(nrf), false, nrf)
})

test('clause 3z2b: without the sender, 2z2\'s slow twin reads the pane in under 6 s before /clear and takes 6 s or more over a read after it (E15-D276)', () => {
  const d = fixture({ shim: { clearSession: 'S-next', restoreAfterGets: 1e9, delayAfterClearMs: 6000 } }), dget = () => { const t = Date.now(); shimRun(d, 'pane', 'get', PANE); return Date.now() - t }
  const quick = dget(); shimRun(d, 'pane', 'run', PANE, '/clear'); const slowRead = dget()
  assert.ok(quick < 6000, `${quick} ms`)
  assert.ok(slowRead >= 6000, `${slowRead} ms`)
})

test('clause 3z3: without the sender, the warned fixture names S in a warned line and its handoff predates the warning, its twin names no session, and each holds the held message and its marker (E15-D277)', () => {
  const w = warnedFx(true), t = warnedFx(false), entries = (x) => parseRecord(fs.readFileSync(x.record, 'utf8')).entries
  assert.notEqual(sessionWarned(entries(w), 'S'), null)
  assert.equal(handoffLanded({ handoffPath: w.handoff, memoryPath: memory(w), warnedAt: latchOf(w, 'S') }), false)
  assert.equal(sessionWarned(entries(t), 'S'), null)
  for (const x of [w, t]) {
    assert.equal(fs.readFileSync(path.join(x.run, 'held/a', HELD), 'utf8'), 'probe message')
    assert.deepEqual(pendingOf(x), [HELD])
  }
})

test('clause 3z4: without the sender, 2z5\'s shim reads working twice then idle, the record naming no warned session before the read that returns idle and naming S (or, in the twin, S9 and not S) after it, the shim writing the line during that read (E15-D277)', () => {
  // 2z5's fixtures: the pane working on the first two reads and idle on the third, no warned line before the third
  // read, and the line naming S (or S9) once that read has written it.
  const proof = []
  for (const named of ['S', 'S9']) {
    const fx = lateWarnFx(named)
    const get = () => getPane(fx).agent_status
    const warnedNow = () => sessionWarned(parseRecord(fs.readFileSync(fx.record, 'utf8')).entries, named) !== null
    const w0 = warnedNow(), s1 = get(), w1 = warnedNow(), s2 = get(), w2 = warnedNow(), s3 = get(), w3 = warnedNow()
    const otherNone = sessionWarned(parseRecord(fs.readFileSync(fx.record, 'utf8')).entries, named === 'S' ? 'S9' : 'S') === null
    proof.push([named, w0, s1, w1, s2, w2, s3, w3, otherNone])
  }
  assert.deepEqual(proof, [['S', false, 'working', false, 'working', false, 'idle', true, true], ['S9', false, 'working', false, 'working', false, 'idle', true, true]])
})

test('clause 3z5: without the sender, 2z6\'s pane reads working on every read, and its record names S in a warned line from the start (E15-D277)', () => {
  const wb = warnedFx(true)
  setShim(wb, { panes: { [PANE]: { status: 'working', session: 'S', busy: 0 } } })
  const wbStatus = [1, 2, 3].map(() => getPane(wb).agent_status)
  assert.deepEqual(wbStatus, ['working', 'working', 'working'])
  assert.notEqual(sessionWarned(parseRecord(fs.readFileSync(wb.record, 'utf8')).entries, 'S'), null)
})

test('clause 3z6: without the sender, 2z7\'s record names the late session in a warned line only from the third pane read after the resume line\'s typing call, the shim writing it during that read, that read reading idle after two that read working, after a /clear that made the pane report S-next with its restore file naming it, on a session S whose handoff landed (E15-D277)', () => {
  // 2z7's fixtures, read in the order the three-line plan reads them: two pane reads, /clear, three reads (the last ready
  // on S-next with its restore file naming it), the resume line, then three reads, working twice then idle, the last
  // being read RW_READ. The record names no warned S-next (nor S-other) before read RW_READ, and names it once that
  // read has written it. The old session S is handed off.
  const rwProof = []
  for (const named of ['S-next', 'S-other']) {
    const fx = resumedWarnFx(named), herdr = (...a) => shimRun(fx, ...a)
    const get = () => getPane(fx)
    const warnedNow = () => sessionWarned(parseRecord(fs.readFileSync(fx.record, 'utf8')).entries, named) !== null
    const beforeAll = warnedNow(); get(); get(); herdr('pane', 'run', PANE, '/clear'); const afterClear = warnedNow()
    const afterReads = [get(), get(), get()], reads = afterReads.map((p) => p.agent_status), ready = afterReads[2].agent_session.value
    const rf = JSON.parse(fs.readFileSync(at(fx, () => restoreFile(PANE)), 'utf8')).session_id
    herdr('pane', 'run', PANE, RESUME_LINE); const afterResume = warnedNow()
    const late = [], seen = []
    for (let k = 0; k < 3; k++) { late.push(get().agent_status); seen.push(warnedNow()) }
    rwProof.push([named, beforeAll, afterClear, reads, ready, rf, afterResume, late, seen, handoffLanded({ handoffPath: fx.handoff, memoryPath: memory(fx), warnedAt: latchOf(fx, 'S') })])
  }
  const rwWant = (named) => [named, false, false, ['working', 'working', 'idle'], 'S-next', 'S-next', false, ['working', 'working', 'idle'], [false, false, true], true]
  assert.deepEqual(rwProof, [rwWant('S-next'), rwWant('S-other')])
})
