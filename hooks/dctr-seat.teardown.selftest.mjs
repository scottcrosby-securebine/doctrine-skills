// Behavioural tamper test for the seat hook's marker lifecycle and its TEARDOWN paths, plus the one
// PLACEMENT path that fails the same way — a reservation that cannot be made.
//
//   node hooks/dctr-seat.teardown.selftest.mjs      exit 0 all clauses passed, 1 otherwise
//
// A seat gets no pane (cut-list C2): SubagentStart writes its marker, SubagentStop removes it (a codex seat's
// stays, naming its job, until SessionEnd), and liveWork reads those markers for auto-cycle (seams S2 to S5).
// SessionEnd is the most destructive code in hooks/: it unlinks seat markers, closes any gate pane left behind and
// removes a session's state directory. A wrong decision either abandons live panes with nothing left that can find
// them, or deletes the records needed to tear them down. Both failures are silent.
//
// Three clauses, as this repo requires: break it and the check trips, a healthy teardown stays
// quiet, and each fixture is proved to carry its defect WITHOUT the hook. A tripwire `herdr` first
// on PATH records every call and can be told to fail a close, which is the case the repairs are for.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a clause means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ownPidNs, PIDLESS_STALE_FACTOR, PLACEMENT_STALE_MS, sleepMs, sideOccupants, liveWork } from './dctr-state.mjs'
import { seatPlacement } from './dctr-lib.mjs'

const hook = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dctr-seat.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-teardown-'))
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
const calls = path.join(tmp, 'calls')
const gateLauncher = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dctr-gate.mjs')

// Answers `pane get` with a real-shaped, unfocused pane, and `pane layout` with the session pane alone.
//
// TWO close failures, because they are not the same failure and the code must not treat them alike.
// DCTR_TEST_CLOSE_FAILS names a pane whose close fails for a reason that tells us nothing about
// whether the pane is still there — a transport error. DCTR_TEST_CLOSE_GONE names a pane herdr
// answers `pane_not_found` for, which is an ANSWER: that pane is already closed. Both exit 1 and both
// throw in the hook, so a fixture carrying only the first certifies "a close that failed keeps its
// record" against the one input for which it is right, and never against the everyday one.
//
// The payloads are the shapes the real tool produces, confirmed by asking it:
//   herdr pane close w7W:pNOPE -> {"error":{"code":"pane_not_found",...},"id":"cli:pane:close"}  rc=1
//   herdr tab close  <gone>    -> {"error":{"code":"tab_not_found",...}}                          rc=1
// The tab code is DIFFERENT, so a predicate widened to cover panes does not cover tabs.
fs.writeFileSync(path.join(bin, 'herdr'), `#!/usr/bin/env bash
echo "$@" >> ${JSON.stringify(calls)}
# A moved gate's file REPLACED while its lookup is in flight: the window between the lookup a drop is
# judged on and the drop itself, which must not take a record naming another pane.
if [ "$1 $2" = "pane get" ] && [ "$3" = "$DCTR_TEST_REPLACE_ON_GET" ]; then
  printf '%s' "$DCTR_TEST_STEAL_RECORD" > "$DCTR_TEST_REPLACE_FILE"
fi
if [ "$1 $2" = "pane close" ] && [ "$3" = "$DCTR_TEST_CLOSE_FAILS" ]; then
  echo '{"error":{"code":"transport_error","message":"no"}}' >&2; exit 1
fi
if [ "$1 $2" = "pane close" ] && [ "$3" = "$DCTR_TEST_CLOSE_GONE" ]; then
  echo '{"error":{"code":"pane_not_found","message":"pane '"$3"' not found"},"id":"cli:pane:close"}' >&2; exit 1
fi
if [ "$1 $2" = "tab close" ] && [ "$3" = "$DCTR_TEST_CLOSE_GONE" ]; then
  echo '{"error":{"code":"tab_not_found","message":"tab '"$3"' not found"},"id":"cli:tab:close"}' >&2; exit 1
fi
if [ "$1 $2" = "pane get" ] && [ "$3" = "$DCTR_TEST_GET_FAILS" ]; then
  echo '{"error":{"code":"transport_error","message":"no route to server"}}' >&2; exit 1
fi
if [ "$1 $2" = "pane get" ] && [ "$3" = "$DCTR_TEST_GET_GONE" ]; then
  echo '{"error":{"code":"pane_not_found","message":"pane '"$3"' not found"},"id":"cli:pane:get"}' >&2; exit 1
fi
# A moved gate is judged by a SERVER-WIDE lookup, and for a tab gate that is 'tab get', which answers
# a missing tab with its own code. Absent both variables it answers a found tab.
if [ "$1 $2" = "tab get" ] && [ "$3" = "$DCTR_TEST_TABGET_GONE" ]; then
  echo '{"error":{"code":"tab_not_found","message":"tab '"$3"' not found"},"id":"cli:tab:get"}' >&2; exit 1
fi
if [ "$1 $2" = "tab get" ] && [ "$3" = "$DCTR_TEST_TABGET_FAILS" ]; then
  echo '{"error":{"code":"transport_error","message":"no route to server"}}' >&2; exit 1
fi
case "$1 $2" in
  "pane get") echo '{"result":{"pane":{"pane_id":"'"$3"'","focused":false}}}'; exit 0 ;;
  "pane layout") echo '{"result":{"layout":{"panes":[{"pane_id":"w1:p1","rect":{"height":56}}]}}}'; exit 0 ;;
  "pane split") echo '{"result":{"pane":{"pane_id":"w1:pS"}}}'; exit 0 ;;
  "tab create") echo '{"result":{"tab":{"tab_id":"w1:tT"},"root_pane":{"pane_id":"w1:pT"}}}'; exit 0 ;;
  "tab list") echo '{"result":{"tabs":[]}}'; exit 0 ;;
  *) echo '{"result":{}}'; exit 0 ;;
esac
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)

const SESSION = 'teardown-session'
const stateDir = path.join(tmp, `dctr-${SESSION}`)
const seatsDir = path.join(stateDir, 'seats')
let failures = 0
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`)
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`) }
}
// A marker that NAMES a pane: a gate's, or a seat's written before cut-list C2. SessionEnd closes what it names.
const seat = (agent, paneId, agentId) => {
  fs.writeFileSync(path.join(seatsDir, `${agent}.json`), JSON.stringify({ agent, agent_id: agentId ?? `id-${agent}`, role: 'Explore', n: 1, tabId: null, paneId, file: '/t/x.jsonl' }))
}
const reset = () => { fs.rmSync(stateDir, { recursive: true, force: true }); fs.mkdirSync(seatsDir, { recursive: true }); fs.writeFileSync(calls, '') }
const hookEnv = (env = {}) => ({ ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: tmp, HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p1', DCTR_VIEW_REQUEST_DIR: '', CLAUDE_CONFIG_DIR: '', ...env })
const run = (payload, env = {}) => {
  try {
    return { code: 0, out: execFileSync('node', [hook], {
      // BOUNDED. A hook that blocks — on a pipe whose other end is gone, on a herdr that never
      // answers — hangs this suite forever, and an unbounded suite hangs the mutation gate and CI
      // behind it. Observed: an abandoned run sat 34 minutes at zero CPU, asleep in a socket read.
      // A hang is a failure here, not a wait.
      timeout: 30000,
      input: JSON.stringify({ session_id: SESSION, ...payload }), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
      env: hookEnv(env),
    }) }
  } catch (e) { return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') } }
}
// The hook timed from the moment its payload is handed over. It reads stdin only once its modules have loaded, so
// waiting until it starts that read (a preload writes one byte to fd 3 as the hook calls readFileSync(0), which
// needs no /proc and so runs on macOS too) leaves
// node's start-up, which a loaded host stretches without bound, out of what is timed; what is left is the hook's own
// lock waits, closes and hand-off. `atStart` runs at that moment, so a fixture timed against the hook starts there.
const STDIN_READY = `--import=data:text/javascript,${encodeURIComponent("import fs from 'node:fs'; const r = fs.readFileSync; fs.readFileSync = function (f, ...a) { if (f === 0) fs.writeSync(3, 'r'); return r.call(this, f, ...a) }")}`
const runTimed = async (payload, atStart = () => {}, env = {}) => {
  const child = spawn('node', [STDIN_READY, hook], { stdio: ['pipe', 'ignore', 'ignore', 'pipe'], env: hookEnv(env) })
  const exit = new Promise((resolve) => child.on('exit', (code) => resolve(code)))
  const booted = await new Promise((resolve) => { const t = setTimeout(() => resolve(false), 30000); child.stdio[3].once('data', () => { clearTimeout(t); resolve(true) }) }), t0 = Date.now()
  atStart()
  child.stdin.end(JSON.stringify({ session_id: SESSION, ...payload }))
  const bound = setTimeout(() => child.kill('SIGKILL'), 30000)
  const code = await exit
  clearTimeout(bound)
  return { code, booted, t0, took: Date.now() - t0 }
}
const called = (re) => { try { return re.test(fs.readFileSync(calls, 'utf8')) } catch { return false } }
const callLines = (re) => { try { return fs.readFileSync(calls, 'utf8').split('\n').filter((l) => re.test(l)) } catch { return [] } }
/** A live holder of the lock in `dir`: this process's own pid, which breakIfOrphaned will never steal. */
const holdLock = (dir) => { fs.mkdirSync(path.join(dir, 'placement.lock'), { recursive: true }); fs.writeFileSync(path.join(dir, 'placement.lock', 'pid'), String(process.pid)) }

console.log('clause 2 — a healthy teardown closes everything and leaves nothing behind')
{
  reset(); seat('dctr-explore-1', 'w1:s1'); seat('dctr-explore-2', 'w1:s2')
  run({ hook_event_name: 'SessionEnd' })
  check('both seats were closed', called(/pane close w1:s1/) && called(/pane close w1:s2/))
  check('and the state directory is gone', !fs.existsSync(stateDir), fs.existsSync(stateDir) ? fs.readdirSync(stateDir).join(',') : '')
}

console.log('clause 1 — a close that FAILED must keep the record of what it could not close')
{
  reset(); seat('dctr-explore-1', 'w1:s1'); seat('dctr-explore-2', 'w1:s2')
  run({ hook_event_name: 'SessionEnd' }, { DCTR_TEST_CLOSE_FAILS: 'w1:s2' })
  check('it still tried both', called(/pane close w1:s1/) && called(/pane close w1:s2/))
  check('and kept the state directory, because a pane may still be on screen', fs.existsSync(stateDir))
  check('with the markers intact', fs.existsSync(path.join(seatsDir, 'dctr-explore-2.json')))
}

console.log('clause 1 — one unreadable marker must not abandon the seats that are readable')
{
  reset(); seat('dctr-explore-1', 'w1:s1')
  fs.writeFileSync(path.join(seatsDir, 'dctr-broken-9.json'), 'not json at all')
  run({ hook_event_name: 'SessionEnd' })
  check('the readable seat was still closed', called(/pane close w1:s1/))
  check('and nothing was removed, because a record we cannot read is not an answer', fs.existsSync(stateDir))
}

console.log('clause 1 — a pane that is already GONE is an answer, not a failed close')
{
  reset(); seat('dctr-explore-1', 'w1:s1'); seat('dctr-explore-2', 'w1:s2')
  run({ hook_event_name: 'SessionEnd' }, { DCTR_TEST_CLOSE_GONE: 'w1:s2' })
  check('SessionEnd sweeps the state directory when the only close that threw was pane_not_found',
    !fs.existsSync(stateDir),
    fs.existsSync(stateDir) ? `kept: ${fs.readdirSync(stateDir).join(',')}` : '')

  // The tab branch answers a DIFFERENT code, so it needs its own predicate rather than a widened one.
  reset()
  fs.writeFileSync(path.join(seatsDir, 'dctr-explore-3.json'), JSON.stringify({ agent: 'dctr-explore-3', agent_id: 'id-3', role: 'Explore', n: 3, tabId: 'w1:t9', paneId: null, file: '/t/x.jsonl' }))
  run({ hook_event_name: 'SessionEnd' }, { DCTR_TEST_CLOSE_GONE: 'w1:t9' })
  check('SessionEnd sweeps the state directory when a TAB answers tab_not_found',
    !fs.existsSync(stateDir),
    fs.existsSync(stateDir) ? `kept: ${fs.readdirSync(stateDir).join(',')}` : '')
}

console.log('clause 1 — a reservation that cannot be made must stand down, not spin')
{
  // Placement, not teardown, but the same failure shape and the same fixture. The reservation loop
  // read EVERY errno as "that name is taken" and incremented, so an unwritable seats directory or a
  // full disk spun it forever WHILE HOLDING THE PLACEMENT LOCK — measured at 1000 attempts with no
  // exit — blocking every seat behind it. `run` is bounded at 30s, so a spin fails this clause.
  reset()
  fs.chmodSync(seatsDir, 0o500)
  const r = run({ hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'Explore', transcript_path: '/home/u/.claude/projects/-p/s.jsonl' })
  fs.chmodSync(seatsDir, 0o700)
  const logged = (() => { try { return fs.readFileSync(path.join(stateDir, 'hook.log'), 'utf8') } catch { return '' } })()
  check('it exits instead of spinning', r.code === 0, `exit ${r.code}`)
  check('and says which errno stopped it, rather than standing down silently',
    /could not reserve a seat marker \(EACCES/.test(logged), logged.trim().split('\n').pop() || '(no log)')
}

console.log('clause 1: a throw from the hook itself is not logged as herdr refusing')
{
  // N3 (field audit 2026-09-07). Every throw reached one catch that named herdr, so a TypeError in this file sent the
  // reader to the herdr log. Since cut-list C2 a seat makes no host call, so the throw is driven by the stop's own
  // marker read: the session's seats path is a FILE, and reading it as a directory throws ENOTDIR inside the try.
  fs.rmSync(stateDir, { recursive: true, force: true }); fs.mkdirSync(stateDir, { recursive: true }); fs.writeFileSync(seatsDir, 'not a directory'); fs.writeFileSync(calls, '')
  run({ hook_event_name: 'SubagentStop', agent_id: 'a9', agent_type: 'Explore', transcript_path: '/home/u/.claude/projects/-p/s.jsonl' })
  const logged = (() => { try { return fs.readFileSync(path.join(stateDir, 'hook.log'), 'utf8') } catch { return '' } })()
  check('the stand-down names a hook error, not a refusal', /skipped .*hook error: /.test(logged) && !/refused an action/.test(logged), logged.trim().split('\n').pop() || '(no log)')
  let code = null; try { fs.readdirSync(seatsDir) } catch (e) { code = e.code }
  check('the fixture really makes the seats read throw a non-spawn error, and calls no herdr', code === 'ENOTDIR' && !called(/./), `${code}; ${callLines(/./).join(' | ')}`)
  fs.rmSync(seatsDir, { force: true })
}

console.log('clause 1: a seat writes a marker that names no pane, and its stop removes it (S2)')
{
  const WS = path.join(tmp, 'ws', 'doctrine-skills'); fs.mkdirSync(WS, { recursive: true })
  const MARK = path.join(seatsDir, 'dctr-general-purpose-1.json')
  const R = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
  reset()
  run({ hook_event_name: 'SubagentStart', agent_id: 'gp-1', agent_type: 'general-purpose', transcript_path: '/home/u/.claude/projects/-p/s.jsonl', cwd: WS })
  const rec = fs.existsSync(MARK) ? R(MARK) : null
  check('a general-purpose seat\'s start writes its marker in the state directory',
    rec?.agent === 'dctr-general-purpose-1' && rec.agent_id === 'gp-1' && rec.role === 'general-purpose' && rec.n === 1 && typeof rec.file === 'string', JSON.stringify(rec))
  check('and the marker records no pane, tab, label or session pane (D1)',
    rec && !['paneId', 'tabId', 'label', 'sessionPane', 'terminal', 'host'].some((k) => k in rec), JSON.stringify(rec))
  run({ hook_event_name: 'SubagentStop', agent_id: 'gp-1', agent_type: 'general-purpose', transcript_path: '/home/u/.claude/projects/-p/s.jsonl', cwd: WS })
  check('its stop removes the marker', !fs.existsSync(MARK))
  check('and neither called herdr', !called(/./), callLines(/./).join(' | '))
}

console.log('clause 1: a codex seat keeps its marker on the job, not on the wrapper (S3)')
{
  // N18 (field audit 2026-09-07). The codex rescue wrapper returns in about a minute while the job it
  // started runs on for an hour. The stop finds the job record and records it in the marker, which
  // stays until SessionEnd (D3), so liveWork can follow the job.
  const home = path.join(tmp, 'home')
  const WS = path.join(tmp, 'ws', 'doctrine-skills'); fs.mkdirSync(WS, { recursive: true })
  const jobs = path.join(home, '.claude', 'plugins', 'data', 'codex-openai-codex', 'state', 'doctrine-skills-0123abcd', 'jobs')
  fs.mkdirSync(jobs, { recursive: true })
  const now = Date.now()
  const job = (name, createdAt, workspaceRoot, status) => {
    const logFile = path.join(jobs, `${name}.log`)
    fs.writeFileSync(logFile, `codex output for ${name}\n`)
    fs.writeFileSync(path.join(jobs, `${name}.json`), JSON.stringify({ id: name, workspaceRoot, createdAt: new Date(createdAt).toISOString(), status, pid: null, logFile }))
    return path.join(jobs, `${name}.json`)
  }
  // A second state directory under the same root, named for another workspace, whose record claims
  // this workspace and is newer than anything here. The reader picks directories by the workspace
  // basename, so this record is never read; a reader that took every directory would choose it.
  const foreignJobs = path.join(home, '.claude', 'plugins', 'data', 'codex-openai-codex', 'state', 'elsewhere-ffff0000', 'jobs')
  fs.mkdirSync(foreignJobs, { recursive: true })
  const foreignJob = path.join(foreignJobs, 'task-foreign.json')
  fs.writeFileSync(foreignJob, JSON.stringify({ id: 'task-foreign', workspaceRoot: WS, createdAt: new Date(now + 5000).toISOString(), status: 'running', pid: null, logFile: path.join(foreignJobs, 'task-foreign.log') }))
  const oldJob = job('task-old', now - 3600000, WS, 'completed')
  const otherJob = job('task-other', now + 1000, path.join(tmp, 'ws', 'elsewhere'), 'running')
  const runningJob = job('task-run', now, WS, 'running')
  const R = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
  // The seat is made by the real SubagentStart, never by writing its marker, so the marker is the one the hook writes.
  const codexSeat = (id = 'cx-1') => run({ hook_event_name: 'SubagentStart', agent_id: id, agent_type: 'codex:codex-rescue', transcript_path: '/home/u/.claude/projects/-p/s.jsonl', cwd: WS }, { HOME: home })
  const stop = (cwd, id = 'cx-1') => run({ hook_event_name: 'SubagentStop', agent_id: id, agent_type: 'codex:codex-rescue', transcript_path: '/home/u/.claude/projects/-p/s.jsonl', cwd }, { HOME: home })
  const setJob = (status) => { const r = { ...R(runningJob), status }; fs.writeFileSync(`${runningJob}.tmp`, JSON.stringify(r)); fs.renameSync(`${runningJob}.tmp`, runningJob) }

  const MARK = path.join(seatsDir, 'dctr-codex-codex-rescue-1.json')

  reset(); codexSeat()
  check('the real SubagentStart wrote the codex seat\'s marker', fs.existsSync(MARK) && R(MARK).agent_id === 'cx-1' && R(MARK).role === 'codex:codex-rescue', fs.readdirSync(seatsDir).join(','))
  stop(WS)
  check('the marker stays after the wrapper stops', fs.existsSync(MARK))
  check('and records WHICH job the seat started, the newest running one for this workspace',
    R(MARK).codexJob === runningJob, JSON.stringify(R(MARK).codexJob))
  check("and a record in another workspace's state directory is not chosen, though newer", R(MARK).codexJob !== foreignJob)
  check('and no herdr call was made', !called(/./), callLines(/./).join(' | '))
  // The job finishes, then a SECOND codex seat starts and stops. A close-on-next prune, which removed a finished codex
  // seat's marker at the next codex placement, would take the first marker here.
  setJob('completed')
  codexSeat('cx-2'); stop(WS, 'cx-2')
  check('a finished codex seat\'s marker survives the next codex seat\'s start and stop', fs.existsSync(MARK) && R(MARK).agent_id === 'cx-1' && R(MARK).codexJob === runningJob,
    fs.readdirSync(seatsDir).join(','))
  setJob('running')
  run({ hook_event_name: 'SessionEnd' })
  check('the marker stays until SessionEnd, which removes it and the state directory with no herdr call',
    !fs.existsSync(MARK) && !fs.existsSync(stateDir) && !called(/./), fs.existsSync(stateDir) ? fs.readdirSync(stateDir).join(',') : callLines(/./).join(' | '))

  // The codex plugin writes under the Claude Code config dir, which is CLAUDE_CONFIG_DIR when set.
  // A job that exists only there must be the one recorded, though HOME holds a newer running job for this workspace.
  const cfg = path.join(tmp, 'cfg')
  const cfgJobs = path.join(cfg, 'plugins', 'data', 'codex-openai-codex', 'state', 'doctrine-skills-0123abcd', 'jobs')
  fs.mkdirSync(cfgJobs, { recursive: true })
  const cfgJob = path.join(cfgJobs, 'task-cfg.json')
  fs.writeFileSync(cfgJob, JSON.stringify({ id: 'task-cfg', workspaceRoot: WS, createdAt: new Date(now - 1000).toISOString(), status: 'running', pid: null, logFile: path.join(cfgJobs, 'task-cfg.log') }))
  check('the config-dir fixture really puts the job only under the config dir, with a newer running job for this workspace under HOME',
    !fs.readdirSync(jobs).includes('task-cfg.json') && R(runningJob).status === 'running' && R(runningJob).workspaceRoot === WS && Date.parse(R(runningJob).createdAt) > Date.parse(R(cfgJob).createdAt))
  reset(); codexSeat()
  run({ hook_event_name: 'SubagentStop', agent_id: 'cx-1', agent_type: 'codex:codex-rescue', transcript_path: '/home/u/.claude/projects/-p/s.jsonl', cwd: WS }, { HOME: home, CLAUDE_CONFIG_DIR: cfg })
  check('and with CLAUDE_CONFIG_DIR set, the marker records the job under that dir, not under HOME',
    fs.existsSync(MARK) && R(MARK).codexJob === cfgJob, fs.existsSync(MARK) ? JSON.stringify(R(MARK).codexJob) : '(no marker)')
  fs.rmSync(cfg, { recursive: true, force: true })

  // B3: between the stop's marker read and its job-path write, the name can be freed and reused by a NEW seat, or the
  // marker removed. The write must not replace that seat's record, nor recreate a removed one. Driven by holding the
  // placement lock while the stop finds its job, changing the marker, then freeing the lock.
  const raced = async (change) => {
    reset(); codexSeat(); holdLock(stateDir)
    await runTimed({ hook_event_name: 'SubagentStop', agent_id: 'cx-1', agent_type: 'codex:codex-rescue', transcript_path: '/home/u/.claude/projects/-p/s.jsonl', cwd: WS },
      () => setTimeout(() => { change(); fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true }) }, 300), { HOME: home })
    return (() => { try { return fs.readFileSync(path.join(stateDir, 'hook.log'), 'utf8') } catch { return '' } })()
  }
  const stolen = { agent: 'dctr-codex-codex-rescue-1', agent_id: 'cx-NEW', role: 'codex:codex-rescue', n: 1, file: '/t/new.jsonl' }
  let log1 = await raced(() => fs.writeFileSync(MARK, JSON.stringify(stolen)))
  check('the stop does not overwrite a marker that now belongs to a replacement seat',
    fs.existsSync(MARK) && R(MARK).agent_id === 'cx-NEW' && !('codexJob' in R(MARK)) && /no longer this seat's/.test(log1),
    `${fs.existsSync(MARK) ? JSON.stringify(R(MARK)) : '(absent)'}; log ${log1.trim().split('\n').pop()}`)
  log1 = await raced(() => fs.rmSync(MARK, { force: true }))
  check('a marker removed while the stop worked is NOT recreated',
    !fs.existsSync(MARK) && /no longer this seat's/.test(log1), `${fs.existsSync(MARK) ? JSON.stringify(R(MARK)) : '(absent)'}; log ${log1.trim().split('\n').pop()}`)

  reset(); codexSeat(); stop(path.join(tmp, 'ws', 'nowhere'))
  const logged = (() => { try { return fs.readFileSync(path.join(stateDir, 'hook.log'), 'utf8') } catch { return '' } })()
  check('a codex seat whose job cannot be found loses its marker as any other seat', !fs.existsSync(MARK))
  check('and says so', /no codex job record/.test(logged), logged.trim().split('\n').pop() || '(no log)')

  console.log('clause 1: liveWork reports a running seat and a running codex job, and neither once it ends (S4)')
  const saved = process.env.TMPDIR; process.env.TMPDIR = tmp
  try {
    const gp = (ev) => run({ hook_event_name: ev, agent_id: 'gp-1', agent_type: 'general-purpose', transcript_path: '/home/u/.claude/projects/-p/s.jsonl', cwd: WS })
    const isLive = (v) => typeof v === 'string' && v.length > 0
    reset(); gp('SubagentStart')
    const during = [liveWork(SESSION, new Set(['gp-1']), WS), liveWork(SESSION, null, WS)]
    check('a running general-purpose seat is live work, with an in-flight list naming it and with none', during.every(isLive), JSON.stringify(during))
    gp('SubagentStop')
    const after = [liveWork(SESSION, new Set(), WS), liveWork(SESSION, null, WS)]
    check('and is not once it stops', after.every((v) => v === null), JSON.stringify(after))

    reset(); codexSeat(); stop(WS)
    const running = [liveWork(SESSION, new Set(), WS), liveWork(SESSION, null, WS)]
    check('a codex seat whose wrapper stopped is live work while its job runs', running.every(isLive), JSON.stringify(running))
    setJob('completed')
    const done = [liveWork(SESSION, new Set(), WS), liveWork(SESSION, null, WS)]
    check('and is not once the job is terminal, though its marker stays', done.every((v) => v === null) && fs.existsSync(MARK), JSON.stringify(done))
    setJob('running')
  } finally { process.env.TMPDIR = saved }

  console.log('clause 3: the codex fixtures really carry what their clauses lean on, proved without the hook')
  check('the running job really is this workspace, running, and within the last minute',
    R(runningJob).workspaceRoot === WS && R(runningJob).status === 'running' && Date.parse(R(runningJob).createdAt) >= now - 60000)
  check('the old job really is older than the window and the other job really is another workspace, though newer',
    Date.parse(R(oldJob).createdAt) < now - 60000 && R(otherJob).workspaceRoot !== WS && Date.parse(R(otherJob).createdAt) > Date.parse(R(runningJob).createdAt))
  check('the foreign record really claims this workspace, is newer than the running job, and sits in a directory not named for it',
    R(foreignJob).workspaceRoot === WS && Date.parse(R(foreignJob).createdAt) > Date.parse(R(runningJob).createdAt) && !path.basename(path.dirname(foreignJobs)).startsWith('doctrine-skills-'))
}

console.log('clause 1 — SessionEnd moves a RUNNING gate to the unowned directory and closes everything else (E8-R13)')
const gatesDir = path.join(tmp, 'dctr-gates')
const movedFile = (sid, name) => path.join(gatesDir, `${sid}.${name}.json`)
const gate = (agent, ids, done) => {
  const out = path.join(tmp, `${agent}.out`)
  fs.rmSync(`${out}.result`, { force: true })
  if (done) fs.writeFileSync(`${out}.result`, 'exit=0\n')
  fs.writeFileSync(path.join(seatsDir, `${agent}.json`), JSON.stringify({ agent, role: 'gate', n: 1, tabId: null, paneId: null, ...ids, file: out, label: agent }))
}
/** The gate launcher run once in this session's herdr TUI pane, its check never started (the fake's `pane run` runs nothing). */
const launchGate = (tag, env = {}) => { try { execFileSync('node', [gateLauncher, tag, path.join(tmp, `${tag}.out`), '--', 'true'], { timeout: 30000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: hookEnv({ CLAUDE_CODE_SESSION_ID: SESSION, ...env }) }) } catch { /* its log and the calls are what is read */ } }
const waitFor = (pred, ms = 8000) => { const until = Date.now() + ms; while (Date.now() < until) { if (pred()) return true; sleepMs(50) } return pred() }
{
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
  seat('dctr-explore-1', 'w1:s1')
  gate('dctr-gate-1', { paneId: 'w1:g1' }, false)
  gate('dctr-gate-2', { paneId: 'w1:g2' }, true)
  gate('dctr-gate-3', { paneId: 'w1:pR3', tabId: 'w1:tg3' }, false)
  // Another session's marker and an interactive pane: neither is this session's to touch.
  const otherSeats = path.join(tmp, 'dctr-other-session', 'seats'); fs.mkdirSync(otherSeats, { recursive: true })
  fs.writeFileSync(path.join(otherSeats, 'dctr-gate-1.json'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:o1', file: path.join(tmp, 'o1.out') }))
  const panes = path.join(tmp, 'dctr-panes'); fs.mkdirSync(panes, { recursive: true })
  fs.writeFileSync(path.join(panes, 'w1-pI.json'), JSON.stringify({ paneId: 'w1:pI', tee: '/t/i' }))
  run({ hook_event_name: 'SessionEnd' })
  let moved1 = null; try { moved1 = JSON.parse(fs.readFileSync(movedFile(SESSION, 'dctr-gate-1'), 'utf8')) } catch { /* checked below */ }
  check('a running side gate is NOT closed and its marker is moved under <session>.<name>.json with its pane id',
    !called(/^pane close w1:g1$/m) && moved1?.paneId === 'w1:g1', `moved: ${JSON.stringify(moved1)}; calls: ${callLines(/close/).join(' | ')}`)
  check('a running TAB gate is not closed either, and moves the same way',
    !called(/^tab close w1:tg3$/m) && fs.existsSync(movedFile(SESSION, 'dctr-gate-3')))
  check('a FINISHED gate and an ordinary seat are closed as before, and neither moves',
    called(/^pane close w1:g2$/m) && called(/^pane close w1:s1$/m) &&
    !fs.existsSync(movedFile(SESSION, 'dctr-gate-2')) && !fs.existsSync(movedFile(SESSION, 'dctr-explore-1')))
  check('and the state directory goes, since nothing that stayed in it failed', !fs.existsSync(stateDir),
    fs.existsSync(stateDir) ? fs.readdirSync(stateDir).join(',') : '')
  check('another session\'s marker and an interactive pane are untouched',
    fs.existsSync(path.join(otherSeats, 'dctr-gate-1.json')) && fs.existsSync(path.join(panes, 'w1-pI.json')) &&
    !called(/w1:o1|w1:pI/))
  fs.rmSync(path.join(tmp, 'dctr-other-session'), { recursive: true, force: true }); fs.rmSync(panes, { recursive: true, force: true })
}

console.log('clause 1 — a move that FAILS keeps the gate\'s record and the state directory (R1-S1)')
{
  // A session id long enough that its moved name exceeds NAME_MAX, while its own state directory does
  // not: the rename itself throws, with the gate directory's lock taken and nothing at the destination.
  const LONG = 'r'.repeat(250)
  const longState = path.join(tmp, `dctr-${LONG}`), longSeats = path.join(longState, 'seats')
  fs.rmSync(gatesDir, { recursive: true, force: true }); fs.rmSync(longState, { recursive: true, force: true })
  fs.mkdirSync(longSeats, { recursive: true }); fs.writeFileSync(calls, '')
  const out = path.join(tmp, 'long-gate.out'); fs.rmSync(`${out}.result`, { force: true })
  fs.writeFileSync(path.join(longSeats, 'dctr-gate-1.json'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:gL', tabId: null, file: out }))
  fs.writeFileSync(path.join(longSeats, 'dctr-explore-1.json'), JSON.stringify({ agent: 'dctr-explore-1', agent_id: 'x', role: 'Explore', paneId: 'w1:sL', tabId: null, file: '/t/x.jsonl' }))
  run({ hook_event_name: 'SessionEnd', session_id: LONG })
  check('the running gate\'s marker and the state directory both survive a rename that failed',
    fs.existsSync(path.join(longSeats, 'dctr-gate-1.json')) && fs.existsSync(path.join(longState, 'hook.log')),
    fs.existsSync(longState) ? fs.readdirSync(longState).join(',') : 'state directory gone')
  check('and the running gate\'s pane was not closed', !called(/^pane close w1:gL$/m))
  fs.rmSync(longState, { recursive: true, force: true }); fs.rmSync(gatesDir, { recursive: true, force: true })
}

console.log('clause 1 — a RESUMED session id never overwrites its own earlier moved gate (R1-P1)')
{
  // `claude --resume` keeps the session id, and gate names restart from an emptied seats directory, so
  // the ending session's dctr-gate-1 can meet a still-live `<session>.dctr-gate-1.json` moved earlier.
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
  fs.writeFileSync(movedFile(SESSION, 'dctr-gate-1'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:gOLD', tabId: null }))
  gate('dctr-gate-1', { paneId: 'w1:gNEW' }, false); seat('dctr-explore-1', 'w1:s1')
  const before = JSON.parse(fs.readFileSync(movedFile(SESSION, 'dctr-gate-1'), 'utf8')).paneId
  run({ hook_event_name: 'SessionEnd' })
  let after = null; try { after = JSON.parse(fs.readFileSync(movedFile(SESSION, 'dctr-gate-1'), 'utf8')).paneId } catch { /* checked below */ }
  check('the earlier moved record still names its own pane: an occupied destination is a failed move, not a replace',
    before === 'w1:gOLD' && after === 'w1:gOLD', `before ${before}, after ${after}`)
  check('and the new gate keeps its marker and the state directory, with neither gate\'s pane closed',
    fs.existsSync(path.join(seatsDir, 'dctr-gate-1.json')) && !called(/^pane close w1:g(NEW|OLD)$/m),
    callLines(/close/).join(' | '))
  fs.rmSync(gatesDir, { recursive: true, force: true })
}

console.log('clause 1 — SessionEnd unlinks seat markers, which name no pane, with no host call (S5, D2)')
{
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
  // Seat markers made by the real SubagentStart, so they are the shape the hook writes.
  const paneless = (agent, id) => run({ hook_event_name: 'SubagentStart', agent_id: id, agent_type: 'Explore', transcript_path: '/home/u/.claude/projects/-p/s.jsonl' })
  paneless('dctr-explore-1', 'p-1'); paneless('dctr-explore-2', 'p-2')
  check('the two starts wrote two seat markers and called no herdr', fs.readdirSync(seatsDir).filter((f) => f.endsWith('.json')).length === 2 && !called(/./), fs.readdirSync(seatsDir).join(','))
  run({ hook_event_name: 'SessionEnd' })
  check('two pane-less seat markers: the state directory goes and nothing calls herdr', !fs.existsSync(stateDir) && !called(/./),
    fs.existsSync(stateDir) ? fs.readdirSync(seatsDir).join(',') : callLines(/./).join(' | '))

  // Beside a gate whose close FAILS: the gate keeps its record and the state directory, the seat markers still go.
  reset(); paneless('dctr-explore-1', 'p-1'); gate('dctr-gate-1', { paneId: 'w1:g1' }, true)
  run({ hook_event_name: 'SessionEnd' }, { DCTR_TEST_CLOSE_FAILS: 'w1:g1' })
  check('beside a gate whose close failed, the seat marker is unlinked while the gate keeps its marker and the state directory',
    !fs.existsSync(path.join(seatsDir, 'dctr-explore-1.json')) && fs.existsSync(path.join(seatsDir, 'dctr-gate-1.json')) && fs.existsSync(stateDir),
    fs.existsSync(seatsDir) ? fs.readdirSync(seatsDir).join(',') : '(no seats dir)')
  check('and the only herdr call was that gate\'s close', callLines(/./).length === 1 && called(/^pane close w1:g1$/m), callLines(/./).join(' | '))

  // A bare reservation names nothing, not even an agent: it is still counted and kept, as before. Written by hand: it is
  // what a hook killed between reserving a name and completing its marker leaves, which no event produces on purpose.
  reset(); fs.writeFileSync(path.join(seatsDir, 'dctr-explore-9.json'), '{}')
  run({ hook_event_name: 'SessionEnd' })
  check('a bare reservation is not a seat marker: it keeps the state directory', fs.existsSync(path.join(seatsDir, 'dctr-explore-9.json')))
}

console.log('clause 1 — a column that cannot be observed because of a moved marker says which file, in the gate launcher (R1-C2)')
{
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
  const broken = path.join(gatesDir, 'other.dctr-gate-7.json'); fs.writeFileSync(broken, 'not json')
  launchGate('c2')
  let logText = ''; try { logText = fs.readFileSync(path.join(stateDir, 'hook.log'), 'utf8') } catch { /* checked below */ }
  let parses = true; try { JSON.parse(fs.readFileSync(broken, 'utf8')) } catch { parses = false }
  check('the gate launcher\'s log names the unreadable moved marker, not an unreadable layout',
    !parses && logText.includes(broken) && called(/^tab create /m), logText.split('\n').filter((l) => /side column/.test(l)).join(' | '))
  fs.rmSync(gatesDir, { recursive: true, force: true })
}

console.log('clause 1 — SessionEnd exits inside its budget when the lock is busy, and a detached sweep finishes the job (B5)')
{
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
  seat('dctr-explore-1', 'w1:s1'); holdLock(stateDir)
  const r = await runTimed({ hook_event_name: 'SessionEnd' })
  check('the hook exits 0 in under 1,500ms from its payload with the placement lock held by a live process', r.booted && r.code === 0 && r.took < 1500, `took ${r.took}ms, code ${r.code}, booted ${r.booted}`)
  check('and closed nothing while it could not hold the lock', !called(/^pane close w1:s1$/m))
  fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true })
  check('once the lock is free, the detached sweep closes the seat and removes the state directory',
    waitFor(() => called(/^pane close w1:s1$/m) && !fs.existsSync(stateDir)), callLines(/close/).join(' | ') || '(no close)')
}

console.log('clause 1 — a stop leaves a pre-cut marker that names a pane for the SessionEnd sweep, which closes it (rt1)')
{
  // A marker written before cut-list C2 names its seat's pane. The stop has no pane to close any more, so it must not
  // unlink that record: SessionEnd is what closes the pane, and only while a marker names it.
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
  const marker = path.join(seatsDir, 'dctr-explore-1.json')
  fs.writeFileSync(marker, JSON.stringify({ agent: 'dctr-explore-1', agent_id: 'pre-1', role: 'Explore', n: 1, tabId: null, paneId: 'w1:sPRE', file: '/t/x.jsonl', label: 'explore · 1' }))
  run({ hook_event_name: 'SubagentStop', agent_id: 'pre-1', agent_type: 'Explore', transcript_path: '/home/u/.claude/projects/-p/s.jsonl' })
  const logged = (() => { try { return fs.readFileSync(path.join(stateDir, 'hook.log'), 'utf8') } catch { return '' } })()
  check('the stop keeps a marker that names a pane, makes no herdr call, and says why', fs.existsSync(marker) && !called(/./) && /names pane w1:sPRE/.test(logged),
    `marker ${fs.existsSync(marker)}; calls ${callLines(/./).join(' | ')}; log ${logged.trim().split('\n').pop() || '(none)'}`)
  // Stopped, it is no longer live work (p2-r4): a host that names no in-flight list (null) must not keep auto-cycle waiting.
  const saved = process.env.TMPDIR; process.env.TMPDIR = tmp
  let live
  try { live = [liveWork(SESSION, null, '/w'), liveWork(SESSION, new Set(), '/w')] } finally { process.env.TMPDIR = saved }
  check('and once stopped it is not live work, with no in-flight list and with an empty one', live.every((v) => v === null), JSON.stringify(live))
  run({ hook_event_name: 'SessionEnd' })
  check('and SessionEnd then closes that pane and removes the state directory', called(/^pane close w1:sPRE$/m) && !fs.existsSync(stateDir), callLines(/./).join(' | '))
}

console.log('clause 1 — a finishing seat must not delete a replacement that reused its name')
{
  // F3. SubagentStop matches its seat on agent_id when READING, then removes the marker under the placement lock.
  // Between the two the name can be freed and reused by another agent, and a removal by NAME would take the
  // replacement. Driven by holding the lock while the stop reads, then publishing the replacement before freeing it.
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true })
  const marker = path.join(seatsDir, 'dctr-explore-1.json')
  run({ hook_event_name: 'SubagentStart', agent_id: 'agent-OLD', agent_type: 'Explore', transcript_path: '/home/u/.claude/projects/-p/s.jsonl' })
  check('the real SubagentStart wrote the old seat\'s marker', fs.existsSync(marker) && JSON.parse(fs.readFileSync(marker, 'utf8')).agent_id === 'agent-OLD')
  holdLock(stateDir)
  const replacement = JSON.stringify({ agent: 'dctr-explore-1', agent_id: 'agent-NEW', role: 'Explore', n: 1, file: '/t/y.jsonl' })
  let swapped = false
  await runTimed({ hook_event_name: 'SubagentStop', agent_id: 'agent-OLD', agent_type: 'Explore', transcript_path: '/home/u/.claude/projects/-p/s.jsonl' },
    () => setTimeout(() => { fs.writeFileSync(marker, replacement); fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true }); swapped = true }, 300))
  const after = fs.existsSync(marker) ? JSON.parse(fs.readFileSync(marker, 'utf8')) : {}
  check('a marker whose agent_id has changed hands is left alone', swapped && after.agent_id === 'agent-NEW',
    `swapped ${swapped}, marker now ${JSON.stringify(after)}`)
  const logged = (() => { try { return fs.readFileSync(path.join(stateDir, 'hook.log'), 'utf8') } catch { return '' } })()
  check('and the stop read the old seat first: its log says the name now belongs to the new agent', /now belongs to agent-NEW/.test(logged), logged.trim().split('\n').pop() || '(no log)')
}

console.log('clause 1 — a move into the unowned directory waits for THAT directory\'s lock (B6)')
{
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
  gate('dctr-gate-1', { paneId: 'w1:g1' }, false); holdLock(gatesDir)
  const { took, booted } = await runTimed({ hook_event_name: 'SessionEnd' })
  check('with the gate directory locked, the gate is not moved and the hook still exits inside its budget',
    fs.existsSync(path.join(seatsDir, 'dctr-gate-1.json')) && !fs.existsSync(movedFile(SESSION, 'dctr-gate-1')) && booted && took < 1500,
    `took ${took}ms, booted ${booted}; moved ${fs.existsSync(movedFile(SESSION, 'dctr-gate-1'))}`)
  fs.rmSync(path.join(gatesDir, 'placement.lock'), { recursive: true, force: true })
  check('and once it is free, the detached sweep moves it',
    waitFor(() => fs.existsSync(movedFile(SESSION, 'dctr-gate-1')) && !fs.existsSync(stateDir)))
  check('without ever closing the running gate\'s pane', !called(/^pane close w1:g1$/m))
}

console.log('clause 1 — the two lock waits share ONE deadline, so both busy in turn still fit the budget (B5)')
{
  // The placement lock frees part-way through the wait and the gate directory's never does. A second
  // wait that restarted the clock would run the hook past 1,500ms; one deadline holds it inside.
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
  gate('dctr-gate-1', { paneId: 'w1:g1' }, false); holdLock(stateDir); holdLock(gatesDir)
  // Freed 700ms after the payload is handed over, not after the spawn: timed from the spawn, a start-up past 700ms
  // found the lock already free and the restarted wait could no longer show. A wait that restarts its clock at the
  // second lock exits no sooner than 700 + 800ms after the payload; one deadline exits at 800ms. A free that lands
  // past the 800ms wait shows neither, so it fails the clause rather than pass it.
  let freed = null
  const r = await runTimed({ hook_event_name: 'SessionEnd' }, () => setTimeout(() => { fs.rmSync(path.join(stateDir, 'placement.lock'), { recursive: true, force: true }); freed = Date.now() }, 700))
  check('with the placement lock freed at 700ms and the gate directory still held, the hook exits in under 1,500ms',
    r.booted && freed !== null && freed - r.t0 < 800 && r.code === 0 && r.took < 1500 && fs.existsSync(path.join(seatsDir, 'dctr-gate-1.json')),
    `took ${r.took}ms, booted ${r.booted}, freed at ${freed === null ? 'never' : `${freed - r.t0}ms`}`)
  fs.rmSync(path.join(gatesDir, 'placement.lock'), { recursive: true, force: true })
  check('and the detached sweep it handed off to still moves the gate', waitFor(() => fs.existsSync(movedFile(SESSION, 'dctr-gate-1')) && !fs.existsSync(stateDir)))
}

console.log('clause 1 — a placement drops a moved gate ONLY on a server-wide not-found, never from its layout, in the gate launcher (B3)')
{
  reset(); fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
  const mv = (name, ids) => fs.writeFileSync(movedFile('other', name), JSON.stringify({ agent: name, role: 'gate', paneId: null, tabId: null, ...ids }))
  mv('dctr-gate-1', { paneId: 'w9:gA' }); mv('dctr-gate-2', { paneId: 'w9:gB' }); mv('dctr-gate-3', { paneId: 'w9:gC' })
  mv('dctr-gate-4', { paneId: 'w9:pD', tabId: 'w9:tD' }); mv('dctr-gate-5', { paneId: 'w9:pE', tabId: 'w9:tE' })
  launchGate('b3a', { DCTR_TEST_GET_GONE: 'w9:gA', DCTR_TEST_GET_FAILS: 'w9:gB', DCTR_TEST_TABGET_GONE: 'w9:tD', DCTR_TEST_TABGET_FAILS: 'w9:tE' })
  const has = (n) => fs.existsSync(movedFile('other', n))
  check('a pane that answered pane_not_found and a tab that answered tab_not_found are dropped',
    !has('dctr-gate-1') && !has('dctr-gate-4'), `gate-1 ${has('dctr-gate-1')}, gate-4 ${has('dctr-gate-4')}`)
  check('a failed pane lookup, a failed tab lookup and a FOUND pane that is not in this layout all keep their markers',
    has('dctr-gate-2') && has('dctr-gate-5') && has('dctr-gate-3'))
  check('the tab gates were asked about their TAB, and nothing moved was closed',
    called(/^tab get w9:tD$/m) && called(/^tab get w9:tE$/m) && !called(/^pane get w9:p[DE]$/m) && !called(/^(pane|tab) close w9:/m),
    callLines(/w9:/).join(' | '))

  // A marker that names ANOTHER pane by the time the drop runs was not the one judged gone.
  fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
  mv('dctr-gate-6', { paneId: 'w9:gF' })
  launchGate('b3b', { DCTR_TEST_GET_GONE: 'w9:gF', DCTR_TEST_REPLACE_ON_GET: 'w9:gF', DCTR_TEST_REPLACE_FILE: movedFile('other', 'dctr-gate-6'),
      DCTR_TEST_STEAL_RECORD: JSON.stringify({ agent: 'dctr-gate-6', role: 'gate', paneId: 'w9:gNEW', tabId: null }) })
  let after = null; try { after = JSON.parse(fs.readFileSync(movedFile('other', 'dctr-gate-6'), 'utf8')) } catch { /* checked below */ }
  check('a moved marker replaced during its lookup is left alone: the drop removes only the record it judged',
    after?.paneId === 'w9:gNEW', JSON.stringify(after))
  fs.rmSync(gatesDir, { recursive: true, force: true })
}

console.log('clause 1 — a placement lock left by a holder in another pid namespace is broken by the seat hook past the pid-less window')
{
  // A Codex-sandboxed launcher publishes a pid from its own namespace (2, observed), which the host
  // sees as a process that is always alive. Killed while holding the placement lock, it used to
  // block every seat of the session for good. The namespace is WRITTEN, not entered, so this runs on
  // any host; dctr-pane.selftest.mjs enters real ones with `bwrap --unshare-pid` where that runs.
  const lockDir = path.join(stateDir, 'placement.lock')
  const FOREIGN = 'pid:[1]'
  // This process's identity as the lock code publishes it (the link plus its init's start time).
  const own = ownPidNs()
  const plant = (ns) => {
    reset(); fs.mkdirSync(lockDir)
    if (ns !== null) fs.writeFileSync(path.join(lockDir, 'ns'), ns)
    fs.writeFileSync(path.join(lockDir, 'pid'), String(process.pid))
    const t = new Date(Date.now() - (PLACEMENT_STALE_MS * PIDLESS_STALE_FACTOR + 10000)); fs.utimesSync(lockDir, t, t)
  }
  const placed = () => fs.readdirSync(seatsDir).some((f) => f.endsWith('.json'))
  const start = () => run({ hook_event_name: 'SubagentStart', agent_id: 'ns1', agent_type: 'Explore', transcript_path: '/home/u/.claude/projects/-p/s.jsonl' })
  plant(FOREIGN); start()
  check('a lock from another namespace, aged past the pid-less window, is broken and the seat\'s marker is written',
    placed(), fs.readdirSync(seatsDir).join(',') || '(no marker)')
  // Known-good: the same live pid in THIS namespace is a live holder and is never stolen from, at any age.
  plant(own); start()
  check('the same live pid in this namespace keeps the lock, and no marker is written past it',
    !placed() && fs.existsSync(path.join(lockDir, 'pid')))
  // Clause 3: the fixture's pid is alive on this host and its namespace is not this one.
  let live = false; try { process.kill(process.pid, 0); live = true } catch { /* not running */ }
  check('the foreign-lock fixture writes a pid alive on this host under a namespace that is not this one', live && FOREIGN !== own, `${FOREIGN} vs ${own}`)
  fs.rmSync(lockDir, { recursive: true, force: true })
}

console.log('clause 1 — a moved gate in this session\'s layout counts against the cap; one elsewhere does not (B2)')
{
  const saved = process.env.TMPDIR; process.env.TMPDIR = tmp
  try {
    fs.rmSync(gatesDir, { recursive: true, force: true }); fs.mkdirSync(gatesDir, { recursive: true })
    fs.writeFileSync(movedFile('other', 'dctr-gate-1'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: 'w1:gL', tabId: null }))
    fs.writeFileSync(movedFile('other', 'dctr-gate-2'), JSON.stringify({ agent: 'dctr-gate-2', role: 'gate', paneId: 'w9:gX', tabId: null }))
    const layout = [{ pane_id: 'w1:p1' }, ...[1, 2, 3, 4, 5].map((i) => ({ pane_id: `w1:s${i}` })), { pane_id: 'w1:gL' }]
    const five = [1, 2, 3, 4, 5].map((i) => ({ agent: `dctr-explore-${i}`, paneId: `w1:s${i}`, tabId: null }))
    const occ = sideOccupants(five, layout) || []
    check('the in-layout moved gate is an occupant and the out-of-layout one is not',
      occ.some((o) => o.paneId === 'w1:gL') && !occ.some((o) => o.paneId === 'w9:gX'), JSON.stringify(occ.map((o) => o.paneId)))
    check('so five seats plus that gate fill the column and the next placement takes a tab',
      seatPlacement(occ, 'w1:p1') === 'tab' && seatPlacement(five, 'w1:p1') === 'pane')
    fs.writeFileSync(path.join(gatesDir, 'broken.json'), 'not json')
    check('an unreadable moved marker makes the column unknown, which reads as full', sideOccupants(five, layout) === null)
  } finally { process.env.TMPDIR = saved; fs.rmSync(gatesDir, { recursive: true, force: true }) }
}

console.log('clause 3 — the fixtures really carry their defects, proved without the hook')
{
  reset()
  fs.writeFileSync(path.join(seatsDir, 'dctr-broken-9.json'), 'not json at all')
  let reallyBad = false
  try { JSON.parse(fs.readFileSync(path.join(seatsDir, 'dctr-broken-9.json'), 'utf8')) } catch { reallyBad = true }
  check('the unreadable-marker fixture really does not parse', reallyBad)

  const probe = execFileSync('bash', ['-c', `${bin}/herdr pane close w1:s2 >/dev/null 2>&1; echo $?`],
    { encoding: 'utf8', env: { ...process.env, DCTR_TEST_CLOSE_FAILS: 'w1:s2' } }).trim()
  check('the failing-close fixture really fails for that pane', probe === '1', `exit ${probe}`)
  const ok = execFileSync('bash', ['-c', `${bin}/herdr pane close w1:s1 >/dev/null 2>&1; echo $?`],
    { encoding: 'utf8', env: { ...process.env, DCTR_TEST_CLOSE_FAILS: 'w1:s2' } }).trim()
  check('and really succeeds for any other pane', ok === '0', `exit ${ok}`)

  // The gone fixture, proved independently: the right CODE, on stderr, with a non-zero exit. Asserted
  // separately from the exit status because both failures exit 1 and only the code tells them apart —
  // which is the whole of what the clauses above turn on.
  const gone = execFileSync('bash', ['-c', `${bin}/herdr pane close w1:s3 2>&1 1>/dev/null; echo "rc=$?"`],
    { encoding: 'utf8', env: { ...process.env, DCTR_TEST_CLOSE_GONE: 'w1:s3' } }).trim()
  check('the gone fixture really answers pane_not_found, on stderr', /"code":"pane_not_found"/.test(gone), gone)
  check('and really exits non-zero, exactly as a transport failure does', /rc=1/.test(gone), gone)
  const goneTab = execFileSync('bash', ['-c', `${bin}/herdr tab close w1:t3 2>&1 1>/dev/null; echo "rc=$?"`],
    { encoding: 'utf8', env: { ...process.env, DCTR_TEST_CLOSE_GONE: 'w1:t3' } }).trim()
  check('the gone TAB fixture answers tab_not_found, a different code', /"code":"tab_not_found"/.test(goneTab), goneTab)

  reset(); fs.chmodSync(seatsDir, 0o500)
  let reallyUnwritable = false
  try { fs.writeFileSync(path.join(seatsDir, 'probe.tmp'), 'x') } catch (e) { reallyUnwritable = e.code === 'EACCES' }
  fs.chmodSync(seatsDir, 0o700)
  check('the unwritable-seats fixture really refuses a write, with EACCES', reallyUnwritable)

  const getFail = execFileSync('bash', ['-c', `${bin}/herdr pane get w1:s9 2>&1 1>/dev/null; echo "rc=$?"`],
    { encoding: 'utf8', env: { ...process.env, DCTR_TEST_GET_FAILS: 'w1:s9' } }).trim()
  check('the failing-lookup fixture really fails, and with a code that is NOT an answer',
    /transport_error/.test(getFail) && !/not_found/.test(getFail) && /rc=1/.test(getFail), getFail)
}

{
  const tg = (env) => execFileSync('bash', ['-c', `${bin}/herdr tab get w9:tQ 2>&1 1>/dev/null; echo "rc=$?"`], { encoding: 'utf8', env: { ...process.env, ...env } }).trim()
  const gone = tg({ DCTR_TEST_TABGET_GONE: 'w9:tQ' }), fails = tg({ DCTR_TEST_TABGET_FAILS: 'w9:tQ' })
  check('the tab-get fixtures really answer tab_not_found and a transport error, both with rc=1',
    /"code":"tab_not_found"/.test(gone) && /rc=1/.test(gone) && /transport_error/.test(fails) && !/not_found/.test(fails) && /rc=1/.test(fails), `${gone} / ${fails}`)
  const lockDir = path.join(tmp, 'lockprobe'); holdLock(lockDir)
  let live = false; try { process.kill(Number(fs.readFileSync(path.join(lockDir, 'placement.lock', 'pid'), 'utf8')), 0); live = true } catch { /* dead */ }
  const probe = path.join(tmp, 'replace-probe.json'); fs.writeFileSync(probe, '{"paneId":"before"}')
  execFileSync('bash', ['-c', `${bin}/herdr pane get w9:gP >/dev/null 2>&1 || true`],
    { env: { ...process.env, DCTR_TEST_REPLACE_ON_GET: 'w9:gP', DCTR_TEST_REPLACE_FILE: probe, DCTR_TEST_STEAL_RECORD: '{"paneId":"after"}' } })
  check('the replace-on-get fixture really rewrites the moved marker during the lookup', JSON.parse(fs.readFileSync(probe, 'utf8')).paneId === 'after')
  check('the held-lock fixture names a pid that is really alive, so no waiter may steal it', live)
  gate('dctr-gate-8', { paneId: 'w1:g8' }, false); gate('dctr-gate-9', { paneId: 'w1:g9' }, true)
  const recordOf = (a) => JSON.parse(fs.readFileSync(path.join(seatsDir, `${a}.json`), 'utf8')).file
  check('the finished-gate fixture really has its result file, and a running one really has none, at the paths their records name',
    !fs.existsSync(`${recordOf('dctr-gate-8')}.result`) && fs.existsSync(`${recordOf('dctr-gate-9')}.result`),
    `${recordOf('dctr-gate-8')} / ${recordOf('dctr-gate-9')}`)
  const longDest = path.join(tmp, `${'r'.repeat(250)}.dctr-gate-1.json`), longSrc = path.join(tmp, 'long-src.json')
  fs.writeFileSync(longSrc, '{}')
  let longCode = null; try { fs.renameSync(longSrc, longDest) } catch (e) { longCode = e.code }
  check('a moved name built from a 250-character session id really cannot be renamed into, proved without the hook', longCode === 'ENAMETOOLONG', String(longCode))
}

fs.rmSync(tmp, { recursive: true, force: true })
console.log(failures ? `\n${failures} FAILED` : '\nall clauses passed')
process.exit(failures ? 1 : 0)
