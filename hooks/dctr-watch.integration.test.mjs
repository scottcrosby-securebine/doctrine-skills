// node:test suite driving hooks/dctr-watch.mjs, the Codex turn watcher, as dctr-cycle.mjs starts it: one process per
// case with its one JSON argument, a `herdr` PATH shim that logs every call and plays one pane, DCTR_CYCLE_SCRIPT a
// stub that appends each payload the watcher hands it to a file, and, for the Codex process the watcher reads the
// session's background work under, a root process this file starts whose children carry CODEX_SESSION_ID as Codex's
// commands do. Rollouts are the real Codex captures in dctr-codex.fixtures.mjs, with three kinds of edit made here:
// readyTurn rewrites TUI_TURN's final answer to the ready line, unfinished drops TUI_TURN's task_complete, and a few
// cases append records built in the test (a task_started, a tool output, a turn_aborted, a completion given the
// stalled turn's id). Files go under a temp directory this
// file makes, sets as TMPDIR and removes. Titles name the inputs their test runs and the outcome it asserts for them,
// nothing beyond those inputs.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import * as F from './dctr-codex.fixtures.mjs'
import { stateDir, stopHeldFile, processListing } from './dctr-state.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-watch-int-'))
process.env.TMPDIR = tmp
const roots = []
after(async () => {
  // Only the roots, each through its own process handle, never a bare pid the system may have reused. Each child exits
  // on its own once its parent is no longer the root that spawned it.
  for (const { root } of roots) { try { root.kill('SIGKILL') } catch { /* already gone */ } }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
})
const watchScript = path.join(import.meta.dirname, 'dctr-watch.mjs')
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const jl = (lines) => lines.join('\n') + '\n'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (pred) => { for (const end = Date.now() + 30000; !pred() && Date.now() < end;) await sleep(20); return pred() }
const READY = 'Handoff written.\nauto-cycle: ready'
const readyTurn = F.TUI_TURN.map((l) => l.replace('"last_agent_message":"alpha"', `"last_agent_message":${JSON.stringify(READY)}`))
const unfinished = F.TUI_TURN.filter((l) => !l.includes('"task_complete"'))

const bin = path.join(tmp, 'bin')
write(path.join(bin, 'herdr'), `#!/usr/bin/env node
const fs = require('fs')
const args = process.argv.slice(2)
let st = {}; try { st = JSON.parse(fs.readFileSync(process.env.SHIM_STATE, 'utf8')) } catch {}
fs.appendFileSync(process.env.SHIM_LOG, JSON.stringify(args) + '\\n')
if (args[0] === 'pane' && args[1] === 'get') {
  if (st.gone) { process.stderr.write('{"error":{"code":"pane_not_found","message":"no such pane"}}\\n'); process.exit(1) }
  if (st.fails) { process.stderr.write('{"error":{"code":"server_error"}}\\n'); process.exit(1) }
  console.log(JSON.stringify({ result: { pane: { pane_id: args[2], ...(st.status === null ? {} : { agent_status: st.status || 'done' }), ...(st.session !== undefined ? { agent_session: { value: st.session } } : {}) } } }))
}
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
const stub = path.join(tmp, 'cycle-stub.mjs')
// Beside each payload, in <STUB_LOG>.gets: the herdr pane reads logged when it landed, the clock then, whether the file
// STUB_WATCH_FILE names existed then (1 or 0), and whether the process STUB_WATCH_PID names was then alive as a child of
// STUB_WATCH_PPID: 1, or 0 for a zombie, a missing pid or a pid now another parent's (ps exiting 1 with no output at all), or unread for any other ps failure.
write(stub, "import fs from 'node:fs'\nimport { execFileSync } from 'node:child_process'\nconst reads = (() => { try { return fs.readFileSync(process.env.SHIM_LOG, 'utf8').split('\\n').filter((l) => l.startsWith('[\"pane\",\"get\"')).length } catch { return 0 } })()\nconst exists = process.env.STUB_WATCH_FILE && fs.existsSync(process.env.STUB_WATCH_FILE) ? 1 : 0\nconst alive = (() => { if (!process.env.STUB_WATCH_PID) return 0; let out; try { out = execFileSync('ps', ['-o', 'stat=,ppid=', '-p', process.env.STUB_WATCH_PID], { encoding: 'utf8' }).trim() } catch (e) { return e.status === 1 && !String(e.stdout || '').trim() && !String(e.stderr || '').trim() ? 0 : 'unread' } const [st, ppid] = out.split(/\\s+/); return st[0] !== 'Z' && ppid === process.env.STUB_WATCH_PPID ? 1 : 0 })()\nfs.appendFileSync(process.env.STUB_LOG + '.gets', [reads, Date.now(), exists, alive].join(' ') + '\\n')\nfs.appendFileSync(process.env.STUB_LOG, fs.readFileSync(0, 'utf8') + '\\n')\n")
const baseEnv = { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: tmp, HERDR_ENV: '1', TERM_PROGRAM: 'herdr', DCTR_CYCLE_SCRIPT: stub }
// Inherited variables that would change the watcher's host, containment, timings, session or pane, taken out.
const CLEARED = ['HC_TERMINAL_ID', 'DCTR_VIEW_REQUEST_DIR', 'DCTR_WATCH_TIMES', 'CODEX_SESSION_ID', 'HERDR_PANE_ID']
for (const k of CLEARED) delete baseEnv[k]

/** A project whose memory file names a handoff naming a record that is Open with auto-cycle `on`. */
function project(name, on = '- auto-cycle: on cap 10 tier 10000') {
  const dir = path.join(tmp, 'fx', name), proj = path.join(dir, 'proj')
  fs.mkdirSync(path.join(proj, '.git'), { recursive: true })
  write(path.join(proj, '.doctrine/records/r.md'), `# fixture record\n\n- State: Open\n${on}\n`)
  write(path.join(proj, 'SESSION_MEMORY.md'), '# Session memory\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md | state: open\n')
  write(path.join(proj, 'docs/handoffs/h.md'), 'supersedes: none\nphase: `fixture`, state: Open\nrecord: `.doctrine/records/r.md`\nwrapper: doctrine-code\n\n# Handoff\n')
  return { dir, proj, shimLog: path.join(dir, 'shim.log'), shimState: path.join(dir, 'shim.json'), events: path.join(dir, 'events.log') }
}
// Named as Codex names a rollout, so hostOf reads the payload's transcript_path as Codex's, as dctr-cycle.mjs does.
const rollout = (f, lines) => { const p = path.join(f.dir, `rollout-2026-09-28T18-52-46-${path.basename(f.dir)}.jsonl`); write(p, lines.length ? jl(lines) : ''); return p }
const shim = (f, st) => write(f.shimState, JSON.stringify(st))
// No log file is no record; a log that exists is parsed whole, so a malformed or truncated line throws rather than reading as none.
// A file created but not yet written (its first append in flight) is also none; past the one newline ending the last
// record, every line written must parse.
const lines = (file) => { const t = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''; return t === '' ? [] : t.replace(/\n$/, '').split('\n').map((l) => JSON.parse(l)) }
const events = (f) => lines(f.events)
const atEvents = (f) => (fs.existsSync(`${f.events}.gets`) ? fs.readFileSync(`${f.events}.gets`, 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number)) : [])
const readsAtEvents = (f) => atEvents(f).map(([reads]) => reads)
const fileAtEvents = (f) => atEvents(f).map(([, , exists]) => exists === 1)
const pidAtEvents = (f) => fs.readFileSync(`${f.events}.gets`, 'utf8').trim().split('\n').map((l) => ({ 1: true, 0: false })[l.split(' ')[3]] ?? 'unread')
const calls = (f) => lines(f.shimLog)
const gets = (f) => calls(f).filter((c) => c[0] === 'pane' && c[1] === 'get').length
const hookLog = (session) => { try { return fs.readFileSync(path.join(stateDir(session), 'hook.log'), 'utf8') } catch { return '' } }

/** A stand-in Codex process whose children each carry the environment entries given; SIGUSR2 kills them all, and the
 *  root and each child exit once orphaned. Resolves
 *  once every child is running, with `pid` and `end()`, which resolves once no child is left in the process table. */
function codexRoot(kids = [], rootEnv = {}) {
  // `life(i)`: exit at once, or on any later check, when the parent is not the pid passed as argument i (the spawner's,
  // so a parent that died before this process first ran is noticed too), and after 120 s at most.
  const life = (i) => `const p = Number(process.argv[${i}]); const check = () => { if (process.ppid !== p) process.exit() }; check(); setInterval(check, 200); setTimeout(() => process.exit(), 120000)`
  const src = `${life(2)}; const { spawn } = require('child_process'); const ks = JSON.parse(process.argv[1]).map((e) => spawn(process.execPath, ['-e', ${JSON.stringify(life(1))}, String(process.pid)], { env: { ...process.env, ...e }, stdio: 'ignore' })); process.on('SIGUSR2', () => ks.forEach((k) => k.kill('SIGKILL'))); console.log(ks.map((k) => k.pid).join(' '))`
  const root = spawn(process.execPath, ['-e', src, JSON.stringify(kids), String(process.pid)], { env: { ...baseEnv, ...rootEnv }, stdio: ['ignore', 'pipe', 'ignore'] })
  roots.push({ root })
  return new Promise((resolve, reject) => {
    let out = ''
    root.on('close', (code, sig) => { if (!out.includes('\n')) reject(new Error(`stand-in root exited (${code ?? sig}) before naming its children`)) })
    root.stdout.on('data', (d) => {
      out += d
      if (!out.includes('\n')) return
      const pids = out.trim().split(' ').filter(Boolean).map(Number)
      const alive = () => pids.filter((p) => { try { return execFileSync('ps', ['-o', 'stat=', '-p', String(p)], { encoding: 'utf8' }).trim()[0] !== 'Z' } catch { return false } })
      resolve({ pid: root.pid, kids: pids, end: async () => { root.kill('SIGUSR2'); assert.ok(await until(() => alive().length === 0), `children ${alive()} still running`) } })
    })
  })
}

const FAST = { poll: 20, idle: 150, max: 2000 }
/** One watcher run; resolves once it has exited, with how long it ran. */
function watch(f, { session, transcript, from = 0, turn = null, codex = null, pane = 'wX:p1', times = FAST, env = {}, cwd = f.proj }) {
  const args = JSON.stringify({ session, transcript, cwd, project: f.proj, pane, from, turn, codex })
  const t0 = Date.now()
  const c = spawn(process.execPath, [watchScript, args], { env: { ...baseEnv, SHIM_LOG: f.shimLog, SHIM_STATE: f.shimState, STUB_LOG: f.events, DCTR_WATCH_TIMES: JSON.stringify(times), ...env }, stdio: 'ignore' })
  return new Promise((resolve) => c.on('exit', (code) => resolve({ code, ms: Date.now() - t0 })))
}
/** A held fact as the turn's Stop persists it. */
const held = (session, turn, at = 1) => write(stopHeldFile(session), JSON.stringify({ turn, held: true, at }))

test('no argument, a non-JSON argument, and arguments for session na1 with no session field, a session of "", no transcript or a transcript of "", no project or a project of "", no from, a from of "0", a from of null, a from of false, or a from of 1e400: the watcher exits 0, calls herdr zero times, hands nothing on and makes no state dir for na1', async () => {
  const f = project('no-args')
  const full = { session: 'na1', transcript: rollout(f, F.API_ERROR), project: f.proj, from: 0, pane: 'wX:p1' }
  const drop = (k) => { const o = { ...full }; delete o[k]; return [JSON.stringify(o)] }
  for (const argv of [[], ['not json'], drop('session'), drop('transcript'), drop('project'), drop('from'), [JSON.stringify({ ...full, session: '' })], [JSON.stringify({ ...full, transcript: '' })], [JSON.stringify({ ...full, project: '' })], [JSON.stringify({ ...full, from: '0' })], [JSON.stringify({ ...full, from: null })], [JSON.stringify({ ...full, from: false })], [JSON.stringify(full).replace('"from":0', '"from":1e400')]]) {
    const r = spawnSync(process.execPath, [watchScript, ...argv], { env: { ...baseEnv, SHIM_LOG: f.shimLog, SHIM_STATE: f.shimState, STUB_LOG: f.events }, timeout: 10000 })
    assert.equal(r.status, 0)
  }
  assert.equal(calls(f).length, 0)
  assert.deepEqual(events(f), [])
  assert.equal(fs.existsSync(stateDir('na1')), false)
})

test('a project given as the number 5: the poll loop throws reading it, and the watcher logs "watcher error", hands nothing on and exits 0', async () => {
  const f = project('bad-project')
  const args = JSON.stringify({ session: 'b1', transcript: rollout(f, F.API_ERROR), cwd: f.proj, project: 5, pane: 'wX:p1', from: 0 })
  const r = spawnSync(process.execPath, [watchScript, args], { env: { ...baseEnv, SHIM_LOG: f.shimLog, SHIM_STATE: f.shimState, STUB_LOG: f.events }, timeout: 10000 })
  assert.equal(r.status, 0)
  assert.ok(hookLog('b1').includes('auto-cycle watcher: watcher error ('))
  assert.deepEqual(events(f), [])
})

test('a turn a provider 500 ended with no Stop, the session cwd a subfolder of the project: the watcher asks herdr only about pane wX:p1 and hands the hook one StopFailure whose error is internal_server_error, with the session, turn, rollout and that subfolder as cwd, and exits', async () => {
  const f = project('api-error')
  shim(f, { session: 'x1' })
  const t = rollout(f, F.API_ERROR)
  const sub = path.join(f.proj, 'sub')
  const r = await watch(f, { session: 'x1', transcript: t, turn: 'turn-x1', cwd: sub })
  assert.equal(r.code, 0)
  assert.deepEqual(events(f), [{ hook_event_name: 'StopFailure', session_id: 'x1', turn_id: 'turn-x1', transcript_path: t, cwd: sub, error: 'internal_server_error', dctr_watch: true }])
  assert.ok(calls(f).length >= 1)
  assert.deepEqual([...new Set(calls(f).map((c) => JSON.stringify(c)))], [JSON.stringify(['pane', 'get', 'wX:p1'])])
})

test('a turn ended with the prose answer alpha, herdr reading done and nothing under the Codex process: at its 9th pane read or later, past the 150 ms grace at 20 ms polls, the watcher hands the hook one Notification of type idle_prompt and exits', async () => {
  const f = project('idle')
  shim(f, { session: 'y1', status: 'done' })
  const root = await codexRoot()
  await watch(f, { session: 'y1', transcript: rollout(f, F.TUI_TURN), codex: { pid: root.pid, start: null } })
  const ev = events(f)
  assert.equal(ev.length, 1)
  assert.equal(ev[0].hook_event_name, 'Notification')
  assert.equal(ev[0].notification_type, 'idle_prompt')
  assert.ok(readsAtEvents(f)[0] >= 9, `${readsAtEvents(f)} pane reads when it landed`)
})

test('a Stop held for turn-h1 while a child of the Codex process carries CODEX_SESSION_ID work, as the process listing reads it: nothing is handed on while it runs; once it exits, exactly one Stop, landing once that child is gone, with stop_hook_active false, turn turn-h1, the ready message and the Codex process named, and the watcher exits on the ready line', async () => {
  const f = project('held-bg')
  shim(f, { session: 'h1' })
  held('h1', 'turn-h1')
  const root = await codexRoot([{ CODEX_SESSION_ID: 'work' }])
  assert.deepEqual(processListing().procs.filter((p) => p.ppid === root.pid).map((p) => p.session), ['work'])
  const codex = { pid: root.pid, start: null }
  const t = rollout(f, readyTurn)
  const run = watch(f, { session: 'h1', transcript: t, turn: 'turn-h1', codex, times: FAST, env: { STUB_WATCH_PID: String(root.kids[0]), STUB_WATCH_PPID: String(root.pid) } })
  assert.ok(await until(() => gets(f) >= 3))
  assert.deepEqual(events(f), [])
  await root.end()
  await run
  const ev = events(f)
  assert.equal(ev.length, 1)
  assert.deepEqual(pidAtEvents(f), [false], 'the work child was still alive when the Stop landed')
  assert.deepEqual(ev[0], { hook_event_name: 'Stop', session_id: 'h1', turn_id: 'turn-h1', transcript_path: t, cwd: f.proj, stop_hook_active: false, last_assistant_message: READY, dctr_watch: true, dctr_codex: codex })
  assert.ok(hookLog('h1').includes('exit: the turn ended on the ready line'))
})

test('a Stop held for turn-h6, nothing under the Codex process, and after the turn\'s task_complete on the ready line a later line whose output is exactly task_complete: the watcher hands on one Stop whose last_assistant_message is the ready message', async () => {
  const f = project('held-later-line')
  shim(f, { session: 'h6' })
  held('h6', 'turn-h6')
  const later = JSON.stringify({ timestamp: '2026-09-28T18:53:00.000Z', type: 'response_item', payload: { type: 'function_call_output', call_id: 'c1', output: 'task_complete' } })
  const root = await codexRoot()
  await watch(f, { session: 'h6', transcript: rollout(f, [...readyTurn, later]), turn: 'turn-h6', codex: { pid: root.pid, start: null } })
  assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.last_assistant_message]), [['Stop', READY]])
})

test('a ready turn, then a watched turn holding a tool output exactly task_complete and ended by turn_aborted with no answer, herdr reading done and nothing under the Codex process: the watcher hands on one idle_prompt and does not take the earlier turn\'s ready line', async () => {
  const f = project('aborted-after-ready')
  shim(f, { session: 'a1', status: 'done' })
  const ev = (type, payload) => JSON.stringify({ timestamp: '2026-09-28T18:54:00.000Z', type, payload })
  const watched = [ev('event_msg', { type: 'task_started', turn_id: 'turn-a1' }), ev('response_item', { type: 'function_call_output', call_id: 'c2', output: 'task_complete' }), ev('event_msg', { type: 'turn_aborted', turn_id: 'turn-a1', reason: 'interrupted' })]
  const root = await codexRoot()
  await watch(f, { session: 'a1', transcript: rollout(f, [...readyTurn, ...watched]), from: Buffer.byteLength(jl(readyTurn)), turn: 'turn-a1', codex: { pid: root.pid, start: null } })
  assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.notification_type]), [['Notification', 'idle_prompt']])
})

test('a Stop held for turn-h7, nothing under the Codex process, the turn ended on the ready line and then the next prompt\'s user message written before its task_started: the watcher hands on one Stop whose last_assistant_message is the ready message', async () => {
  const f = project('held-next-prompt')
  shim(f, { session: 'h7' })
  held('h7', 'turn-h7')
  const root = await codexRoot()
  await watch(f, { session: 'h7', transcript: rollout(f, [...readyTurn, F.TUI_NEXT[3]]), turn: 'turn-h7', codex: { pid: root.pid, start: null } })
  assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.last_assistant_message]), [['Stop', READY]])
})

test('a Stop held for turn-h2 with the watcher, its Codex process and a helper all carrying the inherited CODEX_SESSION_ID outer-1 and no other child: the helper does not hold it, and the watcher hands on exactly one Stop while the helper is still running', async () => {
  const f = project('held-inherited')
  shim(f, { session: 'h2' })
  held('h2', 'turn-h2')
  const root = await codexRoot([{ CODEX_SESSION_ID: 'outer-1' }], { CODEX_SESSION_ID: 'outer-1' })
  await watch(f, { session: 'h2', transcript: rollout(f, readyTurn), turn: 'turn-h2', codex: { pid: root.pid, start: null }, times: FAST, env: { CODEX_SESSION_ID: 'outer-1', STUB_WATCH_PID: String(root.kids[0]), STUB_WATCH_PPID: String(root.pid) } })
  await root.end()
  assert.deepEqual(events(f).map((e) => e.hook_event_name), ['Stop'])
  assert.deepEqual(pidAtEvents(f), [true], 'the helper was gone when the Stop landed')
})

test('a held fact written for an-earlier-turn while the watcher follows this-turn, the turn ended on alpha with nothing running: the watcher hands on one idle_prompt and no Stop', async () => {
  const f = project('held-stale')
  shim(f, { session: 'h3', status: 'done' })
  held('h3', 'an-earlier-turn')
  const root = await codexRoot()
  await watch(f, { session: 'h3', transcript: rollout(f, F.TUI_TURN), turn: 'this-turn', codex: { pid: root.pid, start: null }, times: FAST })
  assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.notification_type]), [['Notification', 'idle_prompt']])
})

test('a Stop held for turn-h4 on a gate marker with no result file, the turn ended on the ready line and nothing under the Codex process: nothing is handed on while the gate is live; once its result file exists, exactly one Stop for turn-h4, landing once the result file exists', async () => {
  const f = project('held-gate')
  shim(f, { session: 'h4' })
  held('h4', 'turn-h4')
  const out = path.join(f.dir, 'red-team.out')
  write(path.join(stateDir('h4'), 'seats', 'dctr-gate-1.json'), JSON.stringify({ ...F.REDTEAM_MARKER, file: out }))
  const root = await codexRoot()
  const run = watch(f, { session: 'h4', transcript: rollout(f, readyTurn), turn: 'turn-h4', codex: { pid: root.pid, start: null }, times: FAST, env: { STUB_WATCH_FILE: `${out}.result` } })
  assert.ok(await until(() => gets(f) >= 3))
  assert.deepEqual(events(f), [])
  write(`${out}.result`, 'exit=0\n')
  await run
  assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.turn_id]), [['Stop', 'turn-h4']])
  assert.deepEqual(fileAtEvents(f), [true], 'the result file was not there when the Stop landed')
})

test('a Stop held for turn-h5 whose Codex process (pid 999999999) is gone: at its 9th pane read or later, past the 150 ms grace at 20 ms polls, the watcher hands on one Notification of type background_unknown naming "the Codex process is gone" and exits', async () => {
  const f = project('held-unknown')
  shim(f, { session: 'h5' })
  held('h5', 'turn-h5')
  await watch(f, { session: 'h5', transcript: rollout(f, readyTurn), turn: 'turn-h5', codex: { pid: 999999999, start: null } })
  const ev = events(f)
  assert.equal(ev.length, 1)
  assert.equal(ev[0].hook_event_name, 'Notification')
  assert.equal(ev[0].notification_type, 'background_unknown')
  assert.equal(ev[0].dctr_why, 'the Codex process is gone')
  assert.ok(readsAtEvents(f)[0] >= 9, `${readsAtEvents(f)} pane reads when it landed`)
})

test('a turn ended on alpha with nothing under the Codex process, herdr\'s pane read failing with server_error, and herdr\'s pane carrying no agent_status: neither watcher hands anything on, and each exits at its 400 ms longest watch, after 21 pane reads at 20 ms polls', async () => {
  const root = await codexRoot()
  for (const [name, st] of [['read-fails', { fails: true }], ['no-status', { session: 'u-no-status', status: null }]]) {
    const f = project(name)
    shim(f, st)
    await watch(f, { session: `u-${name}`, transcript: rollout(f, F.TUI_TURN), codex: { pid: root.pid, start: null }, times: { ...FAST, max: 400 } })
    assert.deepEqual(events(f), [], name)
    assert.equal(gets(f), 21, name)
    assert.ok(hookLog(`u-${name}`).includes('exit: the turn was watched for the longest time allowed'), name)
  }
})

test('herdr\'s pane carrying no agent_session, and one carrying an empty one, each on a turn a provider 500 ended: the watcher reads no session and hands on the StopFailure internal_server_error', async () => {
  for (const [name, st] of [['no-session', {}], ['empty-session', { session: '' }]]) {
    const f = project(name)
    shim(f, st)
    await watch(f, { session: `x-${name}`, transcript: rollout(f, F.API_ERROR) })
    assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.error]), [['StopFailure', 'internal_server_error']], name)
  }
})

test('herdr naming the session someone-else in the pane: the watcher exits, hands nothing on and logs that herdr names another session in the pane', async () => {
  const f = project('other-session')
  shim(f, { session: 'someone-else', status: 'done' })
  await watch(f, { session: 'o1', transcript: rollout(f, F.TUI_TURN) })
  assert.deepEqual(events(f), [])
  assert.ok(hookLog('o1').includes('exit: herdr names another session in the pane'))
})

test('herdr answering pane_not_found, on an ended turn and on an unfinished one, with an 8 s longest watch: each watcher exits within 6 s, hands nothing on and logs "exit: the pane is gone"', async () => {
  for (const [session, lines] of [['g1', F.TUI_TURN], ['g2', unfinished]]) {
    const f = project(`gone-${session}`)
    shim(f, { gone: true })
    const r = await watch(f, { session, transcript: rollout(f, lines), times: { ...FAST, max: 8000 } })
    assert.ok(r.ms < 6000, `${session} ran ${r.ms} ms`)
    assert.deepEqual(events(f), [])
    assert.ok(hookLog(session).includes('exit: the pane is gone'), session)
  }
})

test('a watcher on an unfinished turn whose session state dir is removed while it runs, then whose pane is gone: it exits without making the state dir again', async () => {
  const f = project('after-end')
  shim(f, { session: 'e1', status: 'working' })
  const run = watch(f, { session: 'e1', transcript: rollout(f, unfinished), times: { ...FAST, max: 8000 } })
  assert.ok(await until(() => fs.existsSync(stateDir('e1'))))
  fs.rmSync(stateDir('e1'), { recursive: true, force: true })
  shim(f, { gone: true })
  await run
  assert.equal(fs.existsSync(stateDir('e1')), false)
})

const STALL_FROM = Buffer.byteLength(jl([...F.PRIOR_TURN_0160, ...F.STALLED_TURN.slice(0, 2)]))
const stalled = [...F.PRIOR_TURN_0160, ...F.STALLED_TURN]
// API_ERROR's provider-500 completion, its turn id swapped for the stalled turn's, so the growing turn is the one it ends.
const STALLED_ID = '01a0ffe0-587c-76a3-a313-2a8c1e489946', ERROR_ID = '01a0ffe0-5b97-7ad0-ab97-d90c427ed20a'
const STALLED_ERROR = F.API_ERROR.at(-1).replaceAll(ERROR_ID, STALLED_ID)

test('an unfinished turn whose rollout has not grown for the 1 s stall time, with a 3 s longest watch: the watcher hands on exactly one StopFailure naming the stall for 1 s and exits before 3 s', async () => {
  const f = project('stall')
  shim(f, { session: 's1', status: 'working' })
  const r = await watch(f, { session: 's1', transcript: rollout(f, stalled), from: STALL_FROM, times: { ...FAST, max: 3000, stall: 1000 } })
  assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.error]), [['StopFailure', 'turn stalled, no rollout write for 1 s with the turn unfinished']])
  assert.ok(r.ms < 3000, `ran ${r.ms} ms`)
})

test('contained (DCTR_VIEW_REQUEST_DIR set, no pane), the same stalled turn: one StopFailure naming the stall for 1 s and herdr called zero times', async () => {
  const f = project('stall-contained')
  await watch(f, { session: 's2', transcript: rollout(f, stalled), from: STALL_FROM, pane: null, times: { ...FAST, max: 3000, stall: 1000 }, env: { DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'views') } })
  assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.error]), [['StopFailure', 'turn stalled, no rollout write for 1 s with the turn unfinished']])
  assert.equal(calls(f).length, 0)
})

test('a rollout appended to every 100 ms for 5 s with a 2 s stall time, then ended by a provider 500 completing that same turn: the watcher hands on only the StopFailure internal_server_error', async () => {
  const f = project('grow')
  shim(f, { session: 's3', status: 'working' })
  const t = rollout(f, stalled)
  const grower = setInterval(() => fs.appendFileSync(t, jl([F.STALLED_TURN.at(-1)])), 100)
  setTimeout(() => { clearInterval(grower); fs.appendFileSync(t, jl([STALLED_ERROR])) }, 5000)
  await watch(f, { session: 's3', transcript: t, from: STALL_FROM, times: { ...FAST, max: 8000, stall: 2000 } })
  clearInterval(grower)
  assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.error]), [['StopFailure', 'internal_server_error']])
})

test('an unfinished turn whose rollout was last written two minutes ago, a 60 s stall time and a 3 s longest watch: the watcher hands on one StopFailure naming the stall for 60 s before its watch ends', async () => {
  const f = project('stall-mtime')
  shim(f, { session: 's4', status: 'working' })
  const t = rollout(f, stalled)
  const old = (Date.now() - 120000) / 1000
  fs.utimesSync(t, old, old)
  assert.ok(Date.now() - fs.statSync(t).mtimeMs >= 119000)
  await watch(f, { session: 's4', transcript: t, from: STALL_FROM, times: { ...FAST, max: 3000, stall: 60000 } })
  assert.deepEqual(events(f).map((e) => [e.hook_event_name, e.error]), [['StopFailure', 'turn stalled, no rollout write for 60 s with the turn unfinished']])
})

test('a new turn started after the watched one, auto-cycle off, and a turn ended on the ready line with nothing under the Codex process: each watcher hands nothing on and logs its exit for that reason', async () => {
  const root = await codexRoot()
  for (const [name, lines, on, why] of [['new-turn', [...F.TUI_TURN, ...F.TUI_COMPACT], undefined, 'exit: a new turn started'], ['off', F.API_ERROR, '- auto-cycle: off', 'exit: auto-cycle is not active'], ['ready', readyTurn, undefined, 'exit: the turn ended on the ready line']]) {
    const f = project(name, on)
    shim(f, { session: `n-${name}`, status: 'done' })
    const r = await watch(f, { session: `n-${name}`, transcript: rollout(f, lines), codex: { pid: root.pid, start: null } })
    assert.equal(r.code, 0)
    assert.deepEqual(events(f), [], name)
    assert.ok(hookLog(`n-${name}`).includes(why), name)
  }
})

test('without the watcher: TUI_TURN holds one task_complete whose last_agent_message is alpha, API_ERROR\'s task_complete carries an error, STALLED_TURN holds no task_complete or turn_aborted, and TUI_COMPACT opens with a task_started', () => {
  const types = (ls) => ls.map((l) => JSON.parse(l)).filter((e) => e.type === 'event_msg').map((e) => e.payload)
  assert.deepEqual(types(F.TUI_TURN).filter((p) => p.type === 'task_complete').map((p) => p.last_agent_message), ['alpha'])
  assert.ok(types(F.API_ERROR).find((p) => p.type === 'task_complete')?.error)
  assert.equal(types(F.STALLED_TURN).filter((p) => p.type === 'task_complete' || p.type === 'turn_aborted').length, 0)
  assert.equal(types(F.TUI_COMPACT)[0].type, 'task_started')
  assert.equal(readyTurn.filter((l) => l.includes(JSON.stringify(READY))).length, 1)
})

test('without the watcher, the module-scope fixtures: READY ends on the ready line; readyTurn is TUI_TURN with only its final answer changed; unfinished is TUI_TURN less its task_complete; stalled is PRIOR_TURN_0160 then STALLED_TURN and STALL_FROM falls inside STALLED_TURN; STALLED_ERROR completes the stalled turn with an error; TUI_NEXT[3] is a user message that TUI_TURN does not hold; FAST polls every 20 ms with a 150 ms grace and a 2 s longest watch; CLEARED names the five inherited variables baseEnv drops, and baseEnv holds none of them', () => {
  const payloads = (ls) => ls.map((l) => JSON.parse(l)).filter((e) => e.type === 'event_msg').map((e) => e.payload)
  assert.equal(READY.split('\n').at(-1), 'auto-cycle: ready')
  assert.equal(readyTurn.length, F.TUI_TURN.length)
  assert.deepEqual(readyTurn.filter((l, i) => l !== F.TUI_TURN[i]).map((l) => JSON.parse(l).payload.last_agent_message), [READY])
  assert.equal(unfinished.length, F.TUI_TURN.length - 1)
  assert.equal(payloads(unfinished)[0].type, 'task_started')
  assert.equal(payloads(unfinished).filter((p) => p.type === 'task_complete').length, 0)
  assert.deepEqual(stalled, [...F.PRIOR_TURN_0160, ...F.STALLED_TURN])
  assert.ok(STALL_FROM > Buffer.byteLength(jl(F.PRIOR_TURN_0160)) && STALL_FROM < Buffer.byteLength(jl(stalled)))
  assert.equal(payloads(F.STALLED_TURN).find((p) => p.type === 'task_started').turn_id, STALLED_ID)
  const se = JSON.parse(STALLED_ERROR).payload
  assert.deepEqual([se.type, se.turn_id, Boolean(se.error)], ['task_complete', STALLED_ID, true])
  assert.deepEqual(FAST, { poll: 20, idle: 150, max: 2000 })
  assert.deepEqual(CLEARED, ['HC_TERMINAL_ID', 'DCTR_VIEW_REQUEST_DIR', 'DCTR_WATCH_TIMES', 'CODEX_SESSION_ID', 'HERDR_PANE_ID'])
  assert.deepEqual(CLEARED.filter((k) => k in baseEnv), [])
  const next = JSON.parse(F.TUI_NEXT[3])
  assert.deepEqual([next.type, next.payload.type, next.payload.role], ['response_item', 'message', 'user'])
  assert.ok(!F.TUI_TURN.includes(F.TUI_NEXT[3]) && !F.TUI_TURN.some((l) => l.includes(next.payload.id)))
})
