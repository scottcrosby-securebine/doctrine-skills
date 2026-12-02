// Behavioural tamper test: the seat hook reaches no host (cut-list C2, e20-c2 seams S1 and S6).
//
//   node hooks/dctr-seat.contained.selftest.mjs      exit 0 all clauses passed, 1 otherwise
//
// A seat gets no pane. The hook still runs on SubagentStart, SubagentStop and SessionEnd to keep the seat markers
// auto-cycle reads, and it must do that without calling `herdr`, `hc` or `herdr-app`: in the herdr TUI, in herdr-core
// and in the contained posture (DCTR_VIEW_REQUEST_DIR set), where it also writes no view request. It proves the negative
// by putting tripwire binaries first on PATH that log every call. A pure assertion cannot catch a process the code
// should never spawn; this can. The commands run are the ones hooks/hooks.json registers, so a registration that
// points somewhere else is driven as shipped.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a clause means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

const HERE = import.meta.dirname
const ROOT = path.dirname(HERE)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-contained-'))
const bridge = path.join(tmp, 'bridge'); fs.mkdirSync(bridge)
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
const tripwire = path.join(tmp, 'host-calls')

// `herdr`, and herdr-core's `hc` and `herdr-app`, earlier on PATH than any real one: each logs its name and arguments.
for (const name of ['herdr', 'hc', 'herdr-app']) {
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\necho "${name} $*" >> ${JSON.stringify(tripwire)}\nexit 0\n`)
  fs.chmodSync(path.join(bin, name), 0o755)
}
const hostCalls = () => { try { return fs.readFileSync(tripwire, 'utf8').split('\n').filter(Boolean) } catch { return [] } }

let bad = 0
const clause = (n, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`); if (!ok) { bad++; console.log('        ' + detail) } }

/** The commands hooks/hooks.json registers for an event whose group matcher takes `subject` (the agent type for a seat
 *  event, the reason for SessionEnd), as Claude Code applies it: no matcher or `*` takes everything, any other is a regex
 *  over the whole subject. ${CLAUDE_PLUGIN_ROOT} is read as this checkout. */
const HOOKS = JSON.parse(fs.readFileSync(path.join(HERE, 'hooks.json'), 'utf8')).hooks
const takes = (m, subject) => !m || m === '*' || new RegExp(`^(?:${m})$`).test(subject)
const registered = (ev, subject = '') => (HOOKS[ev] ?? []).filter((g) => takes(g.matcher, subject)).flatMap((g) => g.hooks.map((h) => h.command.replaceAll('${CLAUDE_PLUGIN_ROOT}', ROOT)))

const HOSTS = {
  tui: { HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HERDR_PANE_ID: 'P1', HERDR_WORKSPACE_ID: 'S1' },
  core: { HC_TERMINAL_ID: 't1', TERM_PROGRAM: 'ghostty' },
  contained: { DCTR_VIEW_REQUEST_DIR: bridge, HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HERDR_PANE_ID: 'P1', HERDR_WORKSPACE_ID: 'S1' },
  'contained-core': { DCTR_VIEW_REQUEST_DIR: bridge, HC_TERMINAL_ID: 't1', TERM_PROGRAM: 'ghostty' },
}
const SEATS = [['a1', 'general-purpose'], ['c1', 'codex:codex-rescue']]
const STRIP = ['DCTR_VIEW_REQUEST_DIR', 'HC_TERMINAL_ID', 'HERDR_ENV', 'TERM_PROGRAM', 'HERDR_PANE_ID', 'HERDR_WORKSPACE_ID', 'HERDR_TAB_ID']
const envFor = (host, session) => {
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: path.join(tmp, session), CLAUDE_CONFIG_DIR: path.join(tmp, 'cfg') }
  for (const k of STRIP) delete env[k]
  return { ...env, ...HOSTS[host] }
}
/** Fire one event through every command registered for it; the run's exit statuses. */
const fire = (host, session, ev, agent, type) => {
  fs.mkdirSync(path.join(tmp, session), { recursive: true })
  const input = JSON.stringify({ hook_event_name: ev, session_id: session, cwd: tmp, transcript_path: path.join(tmp, 't.jsonl'), ...(agent ? { agent_id: agent, agent_type: type } : { reason: 'other' }) })
  return registered(ev, agent ? type : 'other').map((cmd) => spawnSync('sh', ['-c', cmd], { input, env: envFor(host, session), encoding: 'utf8', timeout: 30000 }).status)
}
const markers = (session) => { try { return fs.readdirSync(path.join(tmp, session, `dctr-${session}`, 'seats')).filter((f) => f.endsWith('.json')) } catch { return [] } }
const markerOf = (session, name) => { try { return JSON.parse(fs.readFileSync(path.join(tmp, session, `dctr-${session}`, 'seats', `${name}.json`), 'utf8')) } catch { return null } }
// A running codex job for this workspace, where the codex plugin writes it, so the codex seat's stop finds it.
const JOBS = path.join(tmp, 'cfg', 'plugins', 'data', 'codex-openai-codex', 'state', `${path.basename(tmp)}-h1`, 'jobs')
const JOB = path.join(JOBS, 'task-1.json')
const putJob = () => { fs.mkdirSync(JOBS, { recursive: true }); fs.writeFileSync(JOB, JSON.stringify({ id: 'task-1', status: 'running', workspaceRoot: tmp, createdAt: new Date().toISOString() })) }

// S1: a general-purpose and a codex seat's start and stop, then the session's end, in the herdr TUI and in herdr-core.
// The codex seat's job is running, so its stop takes the job branch and keeps its marker (S3).
for (const host of ['tui', 'core']) {
  fs.rmSync(tripwire, { force: true }); putJob()
  const session = `s1-${host}`, exits = [], afterStart = []
  for (const [a, t] of SEATS) { exits.push(...fire(host, session, 'SubagentStart', a, t)); afterStart.push(markers(session).length) }
  for (const [a, t] of SEATS) exits.push(...fire(host, session, 'SubagentStop', a, t))
  const gp = markerOf(session, 'dctr-general-purpose-1'), cx = markerOf(session, 'dctr-codex-codex-rescue-1')
  clause(`clause 3${host} — after the registered stops, the general-purpose seat's marker is gone and the codex seat's stays, naming its job`,
    gp === null && cx?.agent_id === 'c1' && cx.codexJob === JOB, JSON.stringify({ gp, cx, left: markers(session) }))
  exits.push(...fire(host, session, 'SessionEnd'))
  clause(`clause 4${host} — and SessionEnd removes every marker`, markers(session).length === 0, markers(session).join(','))
  clause(`clause 1${host} — in ${host === 'tui' ? 'the herdr TUI' : 'herdr-core'}, two seats' start and stop and the session's end call herdr, hc and herdr-app ZERO times`,
    hostCalls().length === 0, `host calls: ${hostCalls().join(' | ')}`)
  clause(`clause 2${host} — and the hook ran as registered, exit 0 each time, a marker kept for each seat while it ran`,
    exits.length === 5 && exits.every((c) => c === 0) && JSON.stringify(afterStart) === '[1,2]', JSON.stringify({ exits, afterStart }))
}

// S6: the contained posture, from a herdr TUI pane and from a herdr-core terminal. The seat hook runs as registered, exits
// 0, writes no view request while a seat runs and no seat marker at all, and nothing calls a host.
for (const host of ['contained', 'contained-core']) {
  fs.rmSync(tripwire, { force: true }); putJob()
  const session = `s6-${host}`, exits = [], seen = [], marked = []
  for (const [a, t] of SEATS) { exits.push(...fire(host, session, 'SubagentStart', a, t)); seen.push(fs.readdirSync(bridge).filter((f) => f.endsWith('.json')).length); marked.push(markers(session).length) }
  for (const [a, t] of SEATS) exits.push(...fire(host, session, 'SubagentStop', a, t))
  exits.push(...fire(host, session, 'SessionEnd'))
  clause(`clause 1${host} — contained, a general-purpose and a codex seat exit 0, write no view request and no seat marker, and nothing calls a host`,
    exits.length === 5 && exits.every((c) => c === 0) && JSON.stringify(seen) === '[0,0]' && JSON.stringify(marked) === '[0,0]' && fs.readdirSync(bridge).length === 0 && markers(session).length === 0 && hostCalls().length === 0,
    JSON.stringify({ exits, seen, marked, left: fs.readdirSync(bridge), markers: markers(session), calls: hostCalls() }))
}

// A parent event (no agent_id) must write nothing and call nothing.
fs.rmSync(tripwire, { force: true })
spawnSync('node', [path.join(HERE, 'dctr-seat.mjs')], {
  input: JSON.stringify({ hook_event_name: 'SubagentStart', session_id: 's1', transcript_path: '/x' }),
  env: envFor('contained', 's1'), encoding: 'utf8',
})
clause('clause 1e — a parent event in contained mode writes nothing and calls nothing',
  fs.readdirSync(bridge).length === 0 && hostCalls().length === 0, fs.readdirSync(bridge).join(','))

// The gate launcher from a herdr-core terminal, contained: its check still runs, detached, and it reaches no host.
fs.rmSync(tripwire, { force: true })
const out = path.join(tmp, 'gate.out')
execFileSync('node', [path.join(HERE, 'dctr-gate.mjs'), 'g', out, '--', 'true'], {
  env: { ...envFor('core', 's2'), DCTR_VIEW_REQUEST_DIR: bridge, CLAUDE_CODE_SESSION_ID: 's2' }, encoding: 'utf8',
})
const until = Date.now() + 8000
while (!fs.existsSync(`${out}.result`) && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
clause('clause 1f — in herdr-core, contained, the gate runs detached and calls herdr, hc and herdr-app zero times',
  fs.existsSync(`${out}.result`) && hostCalls().length === 0, `result: ${fs.existsSync(`${out}.result`)}, calls: ${hostCalls().join(' | ')}`)

const fired = (name) => { fs.rmSync(tripwire, { force: true }); execFileSync(path.join(bin, name), ['x']); const was = hostCalls().length === 1; fs.rmSync(tripwire, { force: true }); return was }
clause('clause 3f — each of the three tripwires really logs its call when run, proved without the hook', ['herdr', 'hc', 'herdr-app'].every(fired), '')
clause('clause 3r — hooks.json really registers one command for SubagentStart and SubagentStop of both seat types and for SessionEnd, so the runs above drove something',
  SEATS.every(([, t]) => ['SubagentStart', 'SubagentStop'].every((ev) => registered(ev, t).length === 1)) && registered('SessionEnd', 'other').length === 1,
  JSON.stringify(SEATS.map(([, t]) => [registered('SubagentStart', t), registered('SubagentStop', t)])))
clause('clause 3m — the matcher reading really filters: a group matching only another subject is not taken, and an empty or `*` one is',
  !takes('Bash|Write', 'general-purpose') && takes('', 'x') && takes('*', 'x') && takes('codex:codex-rescue|Explore', 'codex:codex-rescue'), '')

fs.rmSync(tmp, { recursive: true, force: true })
process.exit(bad ? 1 : 0)
