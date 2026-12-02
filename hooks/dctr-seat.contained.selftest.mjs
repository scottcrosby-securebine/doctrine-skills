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

/** The commands hooks/hooks.json registers for an event, ${CLAUDE_PLUGIN_ROOT} read as this checkout. */
const HOOKS = JSON.parse(fs.readFileSync(path.join(HERE, 'hooks.json'), 'utf8')).hooks
const registered = (ev) => (HOOKS[ev] ?? []).flatMap((g) => g.hooks.map((h) => h.command.replaceAll('${CLAUDE_PLUGIN_ROOT}', ROOT)))

const HOSTS = {
  tui: { HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HERDR_PANE_ID: 'P1', HERDR_WORKSPACE_ID: 'S1' },
  core: { HC_TERMINAL_ID: 't1', TERM_PROGRAM: 'ghostty' },
  contained: { DCTR_VIEW_REQUEST_DIR: bridge, HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HERDR_PANE_ID: 'P1', HERDR_WORKSPACE_ID: 'S1' },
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
  return registered(ev).map((cmd) => spawnSync('sh', ['-c', cmd], { input, env: envFor(host, session), encoding: 'utf8', timeout: 30000 }).status)
}
const markers = (session) => { try { return fs.readdirSync(path.join(tmp, session, `dctr-${session}`, 'seats')).filter((f) => f.endsWith('.json')) } catch { return [] } }

// S1: a general-purpose and a codex seat's start and stop, then the session's end, in the herdr TUI and in herdr-core.
for (const host of ['tui', 'core']) {
  fs.rmSync(tripwire, { force: true })
  const session = `s1-${host}`, exits = [], afterStart = []
  for (const [a, t] of SEATS) { exits.push(...fire(host, session, 'SubagentStart', a, t)); afterStart.push(markers(session).length) }
  for (const [a, t] of SEATS) exits.push(...fire(host, session, 'SubagentStop', a, t))
  exits.push(...fire(host, session, 'SessionEnd'))
  clause(`clause 1${host} — in ${host === 'tui' ? 'the herdr TUI' : 'herdr-core'}, two seats' start and stop and the session's end call herdr, hc and herdr-app ZERO times`,
    hostCalls().length === 0, `host calls: ${hostCalls().join(' | ')}`)
  clause(`clause 2${host} — and the hook ran as registered, exit 0 each time, a marker kept for each seat while it ran`,
    exits.length === 5 && exits.every((c) => c === 0) && JSON.stringify(afterStart) === '[1,2]', JSON.stringify({ exits, afterStart }))
}

// S6: the contained posture. No view request while a seat runs, of either kind, and no host call.
fs.rmSync(tripwire, { force: true })
const seen = []
for (const [a, t] of SEATS) { fire('contained', 's6', 'SubagentStart', a, t); seen.push(fs.readdirSync(bridge).filter((f) => f.endsWith('.json')).length) }
for (const [a, t] of SEATS) fire('contained', 's6', 'SubagentStop', a, t)
fire('contained', 's6', 'SessionEnd')
clause('clause 1c — contained, a general-purpose and a codex seat write no view request while they run, and nothing calls a host',
  JSON.stringify(seen) === '[0,0]' && fs.readdirSync(bridge).length === 0 && hostCalls().length === 0, JSON.stringify({ seen, left: fs.readdirSync(bridge), calls: hostCalls() }))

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
clause('clause 3r — hooks.json really registers a command for SubagentStart, SubagentStop and SessionEnd, so the runs above drove something',
  ['SubagentStart', 'SubagentStop', 'SessionEnd'].every((ev) => registered(ev).length === 1), JSON.stringify(['SubagentStart', 'SubagentStop', 'SessionEnd'].map(registered)))

fs.rmSync(tmp, { recursive: true, force: true })
process.exit(bad ? 1 : 0)
