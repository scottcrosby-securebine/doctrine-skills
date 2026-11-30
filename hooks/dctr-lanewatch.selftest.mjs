// Behavioral tamper test for the lane watcher, hooks/dctr-lanewatch.mjs (E15 The lane watcher, Recovery), per
// CLAUDE.md's three clauses.
//
//   node hooks/dctr-lanewatch.selftest.mjs      exit 0 all clauses passed, 1 otherwise
//
// Clause 2 drives the watcher's polls in this process (createWatcher) over fixture runs, and start, stop, a second
// watcher and containment as processes, with a `herdr` PATH shim that logs every call and plays each pane from a state
// file; it never reaches a herdr server. Each defect case sits beside its known-good twin. Clause 3 proves the fixtures
// carry what the clauses rest on without running the watcher.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a clause means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'

let bad = 0
const clause = (n, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`); if (!ok) { bad++; console.log('        ' + detail) } }
process.on('uncaughtException', (e) => { console.log(`FAIL  the suite threw: ${String(e?.stack || e).split('\n').slice(0, 3).join(' | ')}`); process.exit(1) })

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-lanewatch-')))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
const T = path.join(tmp, 'T'); fs.mkdirSync(T)
process.env.TMPDIR = T
// start names the pane's mode file under the config dir, which must never be the real one here; nothing makes it.
const CFG = path.join(tmp, 'config')
process.env.CLAUDE_CONFIG_DIR = CFG
for (const k of Object.keys(process.env)) if (/^(DCTR_|HERDR_)/.test(k)) delete process.env[k]
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t) }
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

const bin = path.join(tmp, 'bin')
write(path.join(bin, 'herdr'), `#!${process.execPath}
const fs = require('fs'), path = require('path')
const dir = process.env.SHIM_DIR, a = process.argv.slice(2)
const s = JSON.parse(fs.readFileSync(path.join(dir, 'shim.json'), 'utf8'))
const log = (o) => fs.appendFileSync(path.join(dir, 'shim.log'), JSON.stringify({ argv: a, caller: process.env.DCTR_CALLER ?? null, ...o }) + '\\n')
if (a[0] === 'pane' && a[1] === 'get') {
  const p = s.panes[a[2]]
  if (!p || p.fail) { log({ failed: true }); process.stderr.write('{"error":{"code":"server_error"}}\\n'); process.exit(1) }
  log({})
  if (p.empty) { console.log('{}'); process.exit(0) }
  console.log(JSON.stringify({ result: { pane: { pane_id: a[2], agent_status: p.status || 'idle', ...(p.session !== null && p.session !== undefined ? { agent_session: { value: p.session } } : {}) } } }))
  process.exit(0)
}
if (a[0] === 'notification') { log({}); console.log('shown'); process.exit(0) }
if (a[0] === 'tab' && a[1] === 'create') { log({}); console.log(JSON.stringify({ result: { tab: { tab_id: 'w5:t5' }, root_pane: { pane_id: 'w5:p5' } } })); process.exit(0) }
// herdr's own limit: a typed line over 1024 bytes is refused while the terminal is in canonical mode.
const long = a.slice(3).flatMap((x) => x.split('\\n')).find((l) => Buffer.byteLength(l) > 1024)
if (a[0] === 'pane' && ['run', 'send-text'].includes(a[1]) && (long !== undefined || s.failRun)) {
  log({ typed: true, failed: true })
  process.stderr.write(JSON.stringify({ error: { code: 'pane_send_failed', message: \`input contains a \${long === undefined ? 0 : Buffer.byteLength(long)}-byte line but the terminal is in canonical mode with a 1024-byte limit\` } }) + '\\n')
  process.exit(1)
}
log({ typed: ['run', 'send-text', 'send-keys', 'prompt'].includes(a[1]) })
// A pane runs its command in a fresh environment, as a herdr pane does: only its PATH, HOME and the shim's directory.
if (a[0] === 'pane' && a[1] === 'run') require('child_process').spawn('/bin/sh', ['-c', a[3]], { detached: true, stdio: 'ignore', env: { PATH: '/usr/bin:/bin', HOME: dir, SHIM_DIR: dir } }).unref()
process.exit(0)
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
process.env.PATH = `${bin}:${process.env.PATH}`

const { createWatcher, POLL_MS, READY_LIMIT_MS, BRIDGE_EXPIRY_MS } = await import('./dctr-lanewatch.mjs')
const { laneOf, shq, launchFlags } = await import('./dctr-lib.mjs')
const { restoreFile, stateDir, modeFile } = await import('./dctr-state.mjs')
const lanewatch = await import('./dctr-lanewatch.mjs')
const { bridgeFile } = await import('./dctr-bridge.mjs')
const WATCH = path.join(import.meta.dirname, 'dctr-lanewatch.mjs')

const kickoff = (h) => `# memory\n\n## Next Session Kickoff\n\nhandoff: ${h} | state: open\n`
let n = 0
/** A run in a git repo named `fxrepo-<n>`, one worktree per role with a kickoff chain to its record, lane.log naming
 *  each role's pane, and the shim playing those panes. */
function fixture(roles, { extraLog = [] } = {}) {
  const dir = path.join(tmp, `f${++n}`), repo = path.join(dir, `fxrepo-${n}`)
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
  const run = path.join(repo, '.doctrine/records/orchestrate'); fs.mkdirSync(run, { recursive: true })
  const fx = { dir, repo, run, record: {}, pane: {}, wt: {} }
  const panes = {}, lines = []
  let i = 0
  for (const [r, p] of Object.entries(roles)) {
    const wt = path.join(dir, `wt-${r}`), pane = p.pane || `w1:p${++i}`
    write(path.join(wt, 'SESSION_MEMORY.md'), kickoff('docs/handoffs/h.md'))
    write(path.join(wt, 'docs/handoffs/h.md'), `record: docs/records/${r}.md\n`)
    fx.record[r] = path.join(wt, 'docs/records', `${r}.md`); write(fx.record[r], p.record ?? '- State: Open\n')
    fx.pane[r] = pane; fx.wt[r] = wt
    panes[pane] = { session: p.session === undefined ? `S-${r}` : p.session, status: 'idle', ...p.shim }
    lines.push(`2026-11-09T09:00:00Z orchestrator create ${r} ${pane} ${wt} cd ${wt} && env DCTR_ROLE=${r} claude`)
  }
  write(path.join(run, 'lane.log'), [...lines, ...extraLog].join('\n') + '\n')
  write(path.join(dir, 'shim.json'), JSON.stringify({ panes }))
  write(path.join(dir, 'shim.log'), '')
  return fx
}
const setPanes = (fx, patch) => { const f = path.join(fx.dir, 'shim.json'), s = JSON.parse(fs.readFileSync(f, 'utf8')); for (const [k, v] of Object.entries(patch)) s.panes[k] = { ...s.panes[k], ...v }; fs.writeFileSync(f, JSON.stringify(s)) }
/** A run lock as takeRunLock writes it, naming `pid`, and the pid one names, or null. */
const lockText = (pid, token = '') => `pid ${pid}\nns -\ntoken ${token}\n`
const lockPid = (f) => { try { return /^pid (\d+)\n/.exec(fs.readFileSync(f, 'utf8'))?.[1] ?? null } catch { return null } }
const setShimTop = (fx, patch) => { const f = path.join(fx.dir, 'shim.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), ...patch })) }
const shimLog = (fx) => fs.readFileSync(path.join(fx.dir, 'shim.log'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const events = (fx) => { try { return fs.readFileSync(path.join(fx.run, 'events.log'), 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ').slice(1).join(' ')) } catch { return [] } }
const notes = (fx) => shimLog(fx).filter((e) => e.argv[0] === 'notification')
/** `k` polls of watcher `w` over fixture `fx`. */
const polls = (fx, w, k = 1) => { process.env.SHIM_DIR = fx.dir; for (let j = 0; j < k; j++) w.poll() }
/** A watcher over `fx` whose pane output collects in fx.out, so the suite's own stdout stays its verdict lines. */
const watcher = (fx, mod = { createWatcher }) => { process.env.SHIM_DIR = fx.dir; fx.out = ''; return mod.createWatcher(fx.run, { plugin: '/plugin', out: (s) => { fx.out += s } }) }
const show = (fx) => JSON.stringify({ events: events(fx), calls: shimLog(fx).map((e) => e.argv.slice(0, 3).join(' ')) })
const ago = (ms) => new Date(Date.now() - ms).toISOString()

// ---------------------------------------------------------------- clause 2: the polls

// E15-D9, D10: lane reports.
const inbox = fixture({ a: {} })
const w1 = watcher(inbox)
polls(inbox, w1)
write(path.join(inbox.run, 'inbox/20261109T090000000Z.1-a-report.md'), 'done')
write(path.join(inbox.run, 'inbox/.20261109T090001000Z.2-a-report.md.part'), 'half')
polls(inbox, w1)
const afterOne = events(inbox)
polls(inbox, w1, 2)
clause('clause 2a — a new report in the inbox raises exactly one event line naming it, and a part file none (E15-D9)',
  JSON.stringify(afterOne) === '["report 20261109T090000000Z.1-a-report.md"]', show(inbox))
clause('clause 2b — two more polls over the unchanged inbox add no line (E15-D10)',
  JSON.stringify(events(inbox)) === JSON.stringify(afterOne), show(inbox))
const restarted = watcher(inbox); polls(inbox, restarted)
clause('clause 2b2 — a watcher started again on the same run raises no report events.log already holds',
  JSON.stringify(events(inbox)) === JSON.stringify(afterOne), show(inbox))

// E15-D11, D111, D110: exits and unknown reads.
const exit = fixture({ a: { session: null } }, { extraLog: ['2026-11-09T09:05:00Z orchestrator reset a HEAD', '2026-11-09T09:06:00Z orchestrator create z w9:p9'] })
polls(exit, watcher(exit), 2)
const live = fixture({ a: {} }, { extraLog: ['2026-11-09T09:05:00Z orchestrator reset a HEAD'] })
polls(live, watcher(live), 2)
clause('clause 2c — the pane a role\'s latest create line names reporting no agent session, a reset line after it, on two polls: exactly one exit line naming the role; a create line with no worktree names no pane and is passed over (E15-D11)',
  JSON.stringify(events(exit)) === `["exit a ${exit.pane.a}"]` && shimLog(exit).filter((e) => e.argv[1] === 'get').every((e) => e.argv[2] === exit.pane.a), show(exit))
clause('clause 2d — a pane still reporting an agent session, whatever agent names herdr lists: no event over two polls (E15-D111)',
  events(live).length === 0, show(live))
const unknown = fixture({ a: { shim: { fail: true } } })
const wu = watcher(unknown); polls(unknown, wu)
setPanes(unknown, { [unknown.pane.a]: { fail: false, empty: true } }); polls(unknown, wu)
clause('clause 2e — a pane read that fails, then one that prints {}: no exit event and no typing call (E15-D110)',
  events(unknown).length === 0 && !shimLog(unknown).some((e) => e.typed) && shimLog(unknown).filter((e) => e.argv[1] === 'get').length === 2, show(unknown))

// E15-D12, D13, D14: seat deadlines.
const waves = fixture({ a: {} })
const out = (s) => path.join(waves.wt.a, `${s}.out`)
for (const s of ['s1', 's2', 's3', 's4']) write(out(s), 'x')
write(waves.record.a, ['- State: Open',
  `- wave: ${ago(600000)} seat s1 handle s1.out deadline ${ago(60000)}`,
  `- wave: ${ago(600000)} seat s2 handle s2.out deadline ${ago(60000)}`,
  `- wave: ${ago(600000)} seat s3 handle s3.out`,
  `- wave: ${ago(600000)} seat s4 handle s4.out deadline ${new Date(Date.now() + 3600000).toISOString()}`, ''].join('\n'))
const ww = watcher(waves)
polls(waves, ww); fs.appendFileSync(out('s2'), 'more'); polls(waves, ww); fs.appendFileSync(out('s2'), 'more'); polls(waves, ww)
clause('clause 2f — a seat past its deadline with no growth in its handle file: one event line naming it, over three polls (E15-D12)',
  events(waves).filter((e) => e.startsWith('deadline a s1 line ')).length === 1, show(waves))
clause('clause 2g — a seat past its deadline whose output grows each poll, an undated wave line, and a deadline still ahead: no event (E15-D13, D14)',
  events(waves).every((e) => e.startsWith('deadline a s1 line ')), show(waves))

// E15-D105: standing pauses.
const ROLES = { p: {}, b: {}, q: {}, al: {}, ok: {} }
const pauses = fixture(ROLES)
const wp = watcher(pauses)
polls(pauses, wp)
const quiet = events(pauses).length
const GAINS = {
  p: '- auto-cycle paused: session idle, waiting for you', b: '- State: Blocked. waits on Q2', q: '- question: Q1 opened 2026-11-09T09:00:00Z which way?',
  al: '- alarm: round fired 2026-11-09T09:00:00Z count 4', ok: '- alarm: round fired 2026-11-09T09:00:00Z count 4\n- ruling: R1 2026-11-09T09:10:00Z go on',
}
for (const [r, line] of Object.entries(GAINS)) fs.appendFileSync(pauses.record[r], line + '\n')
polls(pauses, wp, 2)
const pe = events(pauses), one = (r, re) => pe.filter((e) => e.startsWith(`pause ${r} `)).length === 1 && pe.some((e) => e.startsWith(`pause ${r} `) && re.test(e))
clause('clause 2h — each record newly showing a paused line, a Blocked state, an unanswered question and an alarm with no ruling gives exactly one event naming its role and reason, and an alarm with a ruling after it none (E15-D105)',
  quiet === 0 && one('p', /auto-cycle paused: session idle/) && one('b', /Blocked\. waits on Q2/) && one('q', /question Q1 unanswered: which way\?/) &&
  one('al', /round alarm with no ruling/) && !pe.some((e) => e.startsWith('pause ok ')) && pe.length === 4, show(pauses))

// A pause another session sharing a role's record wrote is about that session, not the role's pane: no event. The
// role's own tagged pause gives one.
const owners = fixture({ fp: {}, op: {} })
const wo = watcher(owners)
polls(owners, wo)
fs.appendFileSync(owners.record.fp, '- auto-cycle paused: waiting for your permission approval [session S-other]\n')
fs.appendFileSync(owners.record.op, '- auto-cycle paused: waiting for your permission approval [session S-op]\n')
polls(owners, wo, 2)
const oev = events(owners)
clause('clause 2h2 — a permission pause tagged with another session in a role\'s record gives no event; the role\'s own tagged pause gives one',
  !oev.some((e) => e.startsWith('pause fp ')) && oev.filter((e) => e.startsWith('pause op ') && /waiting for your permission approval/.test(e)).length === 1, show(owners))

// EP4-B1: a pane lookup that fails, comes back empty or names no session never makes another session's tagged pause
// the role's. A role whose session was read once keeps it: its own tagged pause stays raised once, through the failure.
const unk = fixture({ uf: { shim: { fail: true } }, ue: { shim: { empty: true } }, un: { session: null }, uk: { record: '- State: Open\n- auto-cycle: on cap 10 tier 60%\n' } })
const wun = watcher(unk)
polls(unk, wun)
setPanes(unk, { [unk.pane.uk]: { fail: true } })
for (const r of ['uf', 'ue', 'un', 'uk']) fs.appendFileSync(unk.record[r], '- auto-cycle paused: waiting for your permission approval [session S-other]\n')
fs.appendFileSync(unk.record.uk, '- auto-cycle paused: session idle, waiting for you [session S-uk]\n')
polls(unk, wun, 2)
const umid = events(unk).filter((e) => e.startsWith('pause '))
setPanes(unk, { [unk.pane.uk]: { fail: false } })
polls(unk, wun)
const uev = events(unk).filter((e) => e.startsWith('pause '))
clause('clause 2h3 — with the pane lookup failed, empty or naming no session, another session\'s tagged pause gives no event; a role read once keeps its session, so its own tagged pause gives one event while the lookup fails and none more once it recovers',
  umid.length === 1 && /^pause uk line \d+ auto-cycle paused: session idle/.test(umid[0]) && uev.length === 1 && uev[0] === umid[0], show(unk))

// E15-D107: a held ready line.
const asst = (at, text, usage) => JSON.stringify({ type: 'assistant', timestamp: at, uuid: `u-${at}`, message: { role: 'assistant', content: [{ type: 'text', text }], ...(usage ? { usage } : {}) } })
const transcript = (fx, r, lines) => {
  const tr = path.join(fx.dir, `${r}.jsonl`); write(tr, lines.join('\n') + '\n')
  write(restoreFile(fx.pane[r]), JSON.stringify({ session_id: `S-${r}`, transcript_path: tr }))
}
const held = fixture({ old: {}, young: {}, cyc: {} })
for (const r of ['old', 'cyc']) transcript(held, r, [asst(ago(READY_LIMIT_MS + 60000), 'Handoff written.\nauto-cycle: ready')])
transcript(held, 'young', [asst(ago(READY_LIMIT_MS / 2), 'Handoff written.\nauto-cycle: ready')])
// Clause 3b proves the two ages as written, so a suite slowed by load never ages the young one past the limit.
const heldWritten = Date.now()
const wh = watcher(held)
polls(held, wh)
fs.appendFileSync(held.record.cyc, '- auto-cycle: cycle 1 tree abc\n')
polls(held, wh, 2)
clause('clause 2i — a last assistant message ending with the ready line for longer than the ready limit, no cycle line since: one ready event naming it; its twin younger than the limit no ready event, and one whose record gains a cycle line after the first poll no ready event; each of the three, warned by no line, one stalled event and nothing else (E15-D107)',
  events(held).filter((e) => e.startsWith('ready ')).length === 1 && events(held).find((e) => e.startsWith('ready ')).startsWith('ready old S-old ') &&
  JSON.stringify(events(held).filter((e) => e.startsWith('stalled ')).map((e) => e.split(' ').slice(0, 3).join(' '))) === JSON.stringify(['stalled old S-old', 'stalled young S-young', 'stalled cyc S-cyc']) &&
  events(held).length === 4, show(held))
// #135: a ready line no warned line names the session of, which auto-cycle never clears.
const unwarnedAt = ago(1000)
const unw = fixture({ none: {}, own: { record: '- State: Open\n- auto-cycle: warned S-own 60%\n' }, other: { record: '- State: Open\n- auto-cycle: warned S-gone 60%\n' } })
for (const r of ['none', 'own', 'other']) transcript(unw, r, [asst(unwarnedAt, 'Handoff written.\nauto-cycle: ready')])
const wunw = watcher(unw)
polls(unw, wunw)
const unwFirst = events(unw).filter((e) => e.startsWith('stalled '))
const unwOut = unw.out
polls(unw, wunw, 2)
polls(unw, watcher(unw))
clause('clause 2i2 — a ready line whose session no warned line names: one stalled event naming role, session and entry time at the first poll, loud, never again on later polls or after a restart; its twin whose record warns that session none, and one whose record warns another session one (#135)',
  JSON.stringify(unwFirst) === JSON.stringify([`stalled none S-none ${unwarnedAt}`, `stalled other S-other ${unwarnedAt}`]) &&
  JSON.stringify(events(unw).filter((e) => e.startsWith('stalled '))) === JSON.stringify(unwFirst) && /WAITING ON YOU: .*stalled none S-none/.test(unwOut), show(unw))
// #135 R1-4: a transcript whose last line is half-written is a partial read, and no stall is judged from it.
const partAt = ago(2000), partDoneAt = ago(1000)
const part = fixture({ p: {} })
transcript(part, 'p', [asst(partAt, 'Handoff written.\nauto-cycle: ready')])
fs.appendFileSync(path.join(part.dir, 'p.jsonl'), '{"type":"assistant","timestamp":"')
const wpart = watcher(part)
polls(part, wpart)
const partMid = events(part).filter((e) => e.startsWith('stalled '))
fs.writeFileSync(path.join(part.dir, 'p.jsonl'), [asst(partAt, 'Handoff written.\nauto-cycle: ready'), asst(partDoneAt, 'Handoff written.\nauto-cycle: ready')].join('\n') + '\n')
polls(part, wpart)
clause('clause 2i3 — a complete unwarned ready entry followed by a half-written line: no stalled event at that poll; once the line is completed into an assistant entry ending with the ready line, one stalled event naming it (#135)',
  partMid.length === 0 && JSON.stringify(events(part).filter((e) => e.startsWith('stalled '))) === JSON.stringify([`stalled p S-p ${partDoneAt}`]), JSON.stringify({ partMid, ...JSON.parse(show(part)) }))

// E15-D108, D109: context past the resolved tier, and a stale bridge file.
const bridge = (s, used, ageMs = 0) => {
  const f = bridgeFile(s); write(f, JSON.stringify({ session_id: s, window: 1000000, used, t: new Date().toISOString() }))
  const at = (Date.now() - ageMs) / 1000; fs.utimesSync(f, at, at)
}
const ON = '- State: Open\n- auto-cycle: on cap 10 tier 200000\n'
const tier = fixture({ c: { record: ON }, w: { record: `${ON}- auto-cycle: warned S-w 215000\n` } })
for (const r of ['c', 'w']) transcript(tier, r, [asst(ago(60000), 'working', { input_tokens: 150000 })])
const wt = watcher(tier)
bridge('S-c', 205000); bridge('S-w', 205000); polls(tier, wt, 2)
const at205 = events(tier).length
bridge('S-c', 216000); bridge('S-w', 216000); polls(tier, wt)
const at216once = events(tier).length
polls(tier, wt)
clause('clause 2j — a 200,000 tier the first reading of 150,000 raises to 215,000: two polls at 205,000 give nothing, one at 216,000 nothing yet, the second one event, and a twin whose record warns its session none (E15-D108)',
  at205 === 0 && at216once === 0 && JSON.stringify(events(tier)) === '["context c S-c past tier 215000 at 216000"]', show(tier))
const latched = fixture({ l: { record: ON } })
transcript(latched, 'l', [asst(ago(60000), 'working', { input_tokens: 150000 })])
write(path.join(stateDir('S-l'), 'gauge.json'), JSON.stringify({ session_id: 'S-l', firstUsed: 160000 }))
bridge('S-l', 220000); polls(latched, watcher(latched), 2)
clause('clause 2j2 — the first reading is the gauge latch\'s where it has one: a latch first reading of 160,000 sets the tier at 225,000, so two polls at 220,000 give nothing (E15-D108)',
  events(latched).length === 0, show(latched))
const stale = fixture({ x: { record: ON }, y: { record: ON } })
for (const r of ['x', 'y']) transcript(stale, r, [asst(ago(60000), 'working', { input_tokens: 150000 })])
bridge('S-x', 300000, 2 * BRIDGE_EXPIRY_MS); bridge('S-y', 300000, BRIDGE_EXPIRY_MS / 2); const yWritten = Date.now()
polls(stale, watcher(stale), 2)
clause('clause 2k — a bridge file twice the expiry old gives one unknown event and no past-tier line; one half the expiry old gives its past-tier line (E15-D109)',
  JSON.stringify(events(stale).filter((e) => e.startsWith('context x '))) === '["context x S-x unknown"]' &&
  JSON.stringify(events(stale).filter((e) => e.startsWith('context y '))) === '["context y S-y past tier 215000 at 300000"]', show(stale))

// E15-D227, D230, D231: limit events and the account episode.
const RESET = '2026-11-09T12:00:00Z'
const lim = fixture({ a: {}, b: {}, c: {} })
const limLine = (i, r, kind, field) => `2026-11-09T04:00:0${i}.000Z ${r} ${kind} ${field}`
write(path.join(lim.run, 'limits.log'), limLine(1, 'a', 'account', RESET) + '\n')
const wl = watcher(lim)
polls(lim, wl)
const firstEv = events(lim).filter((e) => e.startsWith('limit ')), firstNotes = notes(lim).length
fs.appendFileSync(path.join(lim.run, 'limits.log'), [limLine(2, 'b', 'account', RESET), limLine(3, 'a', 'model', '-'), limLine(4, 'a', 'other', 'server_error')].join('\n') + '\n')
polls(lim, wl, 2)
const limEv = events(lim).filter((e) => e.startsWith('limit ')).slice(1)
const CMD = `roll, then run: node '/plugin/hooks/dctr-send.mjs' wake-all '${lim.run}'`
clause('clause 2l — one line seen on an earlier poll, then three new ones: exactly three limit events over two polls, one per line (E15-D227)',
  firstEv.length === 1 && limEv.length === 3, show(lim))
clause('clause 2m — an account event names the role, the reset time and the wake-all command; a model event the role and /model; an other event the role and the error (E15-D230)',
  firstEv[0] === `limit a account 2026-11-09T04:00:01.000Z reset ${RESET} ${CMD}` && limEv[0] === `limit b account 2026-11-09T04:00:02.000Z reset ${RESET} ${CMD}` &&
  limEv[1] === 'limit a model 2026-11-09T04:00:03.000Z /model' && limEv[2] === 'limit a other 2026-11-09T04:00:04.000Z error server_error', JSON.stringify([firstEv, limEv]))
const midNotes = notes(lim).length
sleep(5)
fs.appendFileSync(path.join(lim.run, 'events.log'), `${new Date().toISOString()} woken a 2026-11-09T04:00:01.000Z\n`)
fs.appendFileSync(path.join(lim.run, 'limits.log'), limLine(5, 'c', 'account', RESET) + '\n')
polls(lim, wl, 2)
const titles = notes(lim).map((e) => e.argv[2])
const limEvents = events(lim).length, limNotes = notes(lim).length
polls(lim, watcher(lim), 2)
clause('clause 2l2 — a watcher started again on the same run raises no limit event events.log already holds, and notifies nothing',
  events(lim).length === limEvents && notes(lim).length === limNotes, show(lim))
clause('clause 2n — two account lines and a model line notify once, a woken line then a third account line once more, each titled with the repo\'s name, the reset time and wake-all, never sent again after a reply that does not parse (E15-D231)',
  firstNotes === 1 && midNotes === 1 && notes(lim).length === 2 && titles.every((t) => t === `${path.basename(lim.repo)} run: account limit, reset ${RESET}; roll, then wake-all`) &&
  notes(lim).every((e) => JSON.stringify(e.argv.slice(3)) === '["--sound","request"]'), JSON.stringify(titles))

// XS-36: only a woken line ends the episode, and a run outside a git repo is named by its path.
const episode = fixture({ a: {}, b: {} })
fs.rmSync(path.join(episode.repo, '.git'), { recursive: true })
write(path.join(episode.run, 'events.log'), `${ago(3700000)} report 20261108T040000000Z.1-a-report.md\n${ago(3600000)} woken a 2026-11-08T04:00:01.000Z\n`)
write(path.join(episode.run, 'limits.log'), limLine(1, 'a', 'account', RESET) + '\n')
const we = watcher(episode)
polls(episode, we)
sleep(5)
fs.appendFileSync(path.join(episode.run, 'events.log'), `${new Date().toISOString()} unfinished a 2026-11-09T04:00:01.000Z\n${new Date().toISOString()} retry b 2026-11-09T04:00:01.000Z\n`)
fs.appendFileSync(path.join(episode.run, 'limits.log'), limLine(2, 'b', 'account', RESET) + '\n')
polls(episode, we)
clause('clause 2n2 — a woken line from before the first notification, or an unfinished or retry line after it, does not end the episode: a later account line notifies nothing; the title of a run in no git repo names the run\'s path (XS-36)',
  notes(episode).length === 1 && notes(episode)[0].argv[2] === `${episode.run} run: account limit, reset ${RESET}; roll, then wake-all`, JSON.stringify(notes(episode).map((e) => e.argv[2])))

// E15-D238: orchestrator stalls.
const stallBad = []
for (const line of ['unwoken orchestrator L', 'unfinished orchestrator L', 'skip orchestrator L no-agent']) {
  const fx = fixture({ a: {} })
  const w = watcher(fx)
  const word = line.split(' ')[0], L0 = '2026-11-09T04:00:01.000Z'
  const ev = (r) => `${new Date().toISOString()} ${line.replace('orchestrator', r).replace(' L', ` ${L0}`)}`
  fs.appendFileSync(path.join(fx.run, 'events.log'), `${ev('orchestrator')}\n${ev('a')}\n`)
  polls(fx, w, 2)
  polls(fx, watcher(fx))
  const t = notes(fx).map((e) => e.argv[2])
  if (t.length !== 1 || !t[0].includes('orchestrator') || !t[0].includes(word)) stallBad.push(`${word}: ${JSON.stringify(t)}`)
}
clause('clause 2o — each unwoken, unfinished and no-agent skip line naming the orchestrator gives exactly one notification naming the orchestrator and the word, a watcher started again after it none; the same line for role a none (E15-D238)',
  stallBad.length === 0, stallBad.join(' || '))

// E15-D214: the pane only through laneOf.
const copy = path.join(tmp, 'copy'); fs.cpSync(import.meta.dirname, copy, { recursive: true })
const libCopy = path.join(copy, 'dctr-lib.mjs'), lib = fs.readFileSync(libCopy, 'utf8')
const READER = 'found = { time: m[1], caller: m[2], role: r, pane, worktree'
fs.writeFileSync(libCopy, lib.replace(READER, "found = { time: m[1], caller: m[2], role: r, pane: r === 'a' ? 'w7:p7' : pane, worktree"))
const viaReader = fixture({ a: { pane: 'w1:p1' } })
setPanes(viaReader, { 'w7:p7': { session: null, status: 'unknown' } })
const copied = await import(path.join(copy, 'dctr-lanewatch.mjs'))
polls(viaReader, watcher(viaReader, copied), 2)
const read = shimLog(viaReader).filter((e) => e.argv[1] === 'get').map((e) => e.argv[2])
const src = fs.readFileSync(WATCH, 'utf8').split('\n')
const laneTextUses = src.filter((l) => /\blaneText\b/.test(l) && !/^\s*\/\//.test(l))
clause('clause 2p — with the reader returning w7:p7 for a while lane.log names w1:p1, the watcher reads w7:p7 alone and raises one exit; its source derives no pane from lane.log but through laneOf (E15-D214)',
  lib.split(READER).length === 2 && JSON.stringify(events(viaReader)) === '["exit a w7:p7"]' && read.length === 2 && read.every((p) => p === 'w7:p7') &&
  !src.some((l) => /LANE_LINE/.test(l)) && laneTextUses.every((l) => /const laneText = readText\(path\.join\(run, 'lane\.log'\)\)|laneRoles\(laneText\)/.test(l)) &&
  laneTextUses.every((l) => !/laneText\.|laneText\)\.|split\(/.test(l.replace(/laneOf\(laneText, role\)/, ''))),
  `${show(viaReader)} ${JSON.stringify(laneTextUses)}`)

// ---------------------------------------------------------------- clause 2: start, stop, single instance, containment

const SCRUBBED = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DCTR_|HERDR_|SHIM_|HC_|TERM_PROGRAM)/.test(k)))
// A call naming a pane runs in a herdr TUI pane, so start reads it (herdrPane), whatever terminal runs the suite.
const TUI = { HERDR_ENV: '1', TERM_PROGRAM: 'herdr' }
function proc(args, env, cwd = tmp) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [WATCH, ...args], { cwd, env: { ...SCRUBBED, ...(env.HERDR_PANE_ID ? TUI : {}), ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    let o = '', e = ''
    c.stdout.on('data', (d) => { o += d }); c.stderr.on('data', (d) => { e += d })
    const kill = setTimeout(() => c.kill('SIGKILL'), 20000)
    c.on('close', (code) => { clearTimeout(kill); resolve({ code, out: o, err: e.trim() }) })
  })
}

// E15-D244, D248, D162.
const st = fixture({})
const T2 = path.join(tmp, 'T2'); fs.mkdirSync(T2)
const nodeShimDir = path.join(tmp, 'nodeshim'), envLog = path.join(tmp, 'node-env.log')
write(path.join(nodeShimDir, 'node'), `#!/bin/sh\nenv > ${envLog}\nexec ${process.execPath} "$@"\n`); fs.chmodSync(path.join(nodeShimDir, 'node'), 0o755)
const startPath = `${nodeShimDir}:${bin}:/usr/bin:/bin`
const rStart = await proc(['start'], { DCTR_ROLE: 'orchestrator', DCTR_CALLER: 'orchestrator', DCTR_RUN: st.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: startPath, TMPDIR: T2, SHIM_DIR: st.dir }, st.repo)
const orch = laneOf(fs.readFileSync(path.join(st.run, 'lane.log'), 'utf8'), 'orchestrator')
clause('clause 2q — start appends an orchestrator create line that laneOf reads as the orchestrator\'s pane and checkout (E15-D244)',
  rStart.code === 0 && orch?.pane === 'w0:p0' && orch?.worktree === st.repo && orch?.caller === 'orchestrator' &&
    /DCTR_ROLE='?orchestrator'? /.test((() => { try { return fs.readFileSync(path.join(st.run, 'launch', 'orchestrator.sh'), 'utf8') } catch { return '' } })()),
  JSON.stringify([rStart, orch]))
clause('clause 2r — start writes its TMPDIR to <run>/tmpdir (E15-D248)',
  fs.existsSync(path.join(st.run, 'tmpdir')) && fs.readFileSync(path.join(st.run, 'tmpdir'), 'utf8') === T2, JSON.stringify(rStart))
const paneCmd = shimLog(st).find((e) => e.argv[0] === 'pane' && e.argv[1] === 'run')?.argv[3]
const nodeEnv = fs.existsSync(envLog) ? Object.fromEntries(fs.readFileSync(envLog, 'utf8').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const stHolder = lockPid(path.join(st.run, 'lanewatch.lock'))
clause('clause 2s — the pane command, run in the pane\'s fresh environment, starts node with DCTR_CALLER=watcher and the DCTR_RUN, PATH and TMPDIR of the start call, and that watcher holds the lock (E15-D162)',
  Boolean(paneCmd) && nodeEnv.DCTR_CALLER === 'watcher' && nodeEnv.DCTR_RUN === st.run && nodeEnv.PATH === startPath && nodeEnv.TMPDIR === T2 && /^\d+$/.test(stHolder ?? ''),
  JSON.stringify([paneCmd, nodeEnv, stHolder]))
const rStStop = await proc(['stop'], { DCTR_RUN: st.run, PATH: startPath, TMPDIR: T2, SHIM_DIR: st.dir })

// E15-D8: one watcher per run.
const single = fixture({ a: {} })
const watchEnv = { DCTR_RUN: single.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: single.dir }
const first = spawn(process.execPath, [WATCH], { env: { ...SCRUBBED, ...watchEnv }, stdio: 'ignore' })
const lock = path.join(single.run, 'lanewatch.lock')
for (let t = 0; t < 100 && !fs.existsSync(lock); t++) sleep(50)
const rSecond = await proc([], watchEnv)
const rStart2 = await proc(['start'], { ...watchEnv, DCTR_ROLE: 'orchestrator', HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0' }, single.repo)
const firstAlive = first.exitCode === null
const firstExit = new Promise((r) => first.on('exit', (code, sig) => r([code, sig])))
const rStop = await proc(['stop'], watchEnv)
const stopped = await Promise.race([firstExit, new Promise((r) => setTimeout(() => r('still running'), 5000))])
clause('clause 2t — a second watcher and a second start on the same run each exit non-zero while the first runs, which stop then ends (E15-D8)',
  rSecond.code !== 0 && rStart2.code !== 0 && firstAlive && rStop.code === 0 && Array.isArray(stopped) && !fs.existsSync(lock) &&
  !shimLog(single).some((e) => e.argv[0] === 'tab'), JSON.stringify([rSecond, rStart2, firstAlive, rStop, stopped]))
if (first.exitCode === null) first.kill('SIGKILL')

// E15-D112: containment.
const cont = fixture({ a: {} })
const contEnv = { DCTR_RUN: cont.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: cont.dir, DCTR_VIEW_REQUEST_DIR: path.join(cont.dir, 'vr'), DCTR_ROLE: 'orchestrator', HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0' }
const rc1 = await proc(['start'], contEnv, cont.repo), rc2 = await proc([], contEnv)
clause('clause 2u — contained, start and the watcher each exit non-zero and the shim logs no call (E15-D112)',
  rc1.code !== 0 && rc2.code !== 0 && shimLog(cont).length === 0 && !fs.existsSync(path.join(cont.run, 'tmpdir')), JSON.stringify([rc1, rc2, shimLog(cont)]))

// herdr-core, measured 2026-11-21: a core first started from a herdr TUI pane hands that pane's HERDR_* to every terminal it runs.
const CORE = { HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_WORKSPACE_ID: 'w2Z' }
const core = fixture({ a: {} })
const rCore = await proc(['start'], { DCTR_ROLE: 'orchestrator', DCTR_CALLER: 'orchestrator', DCTR_RUN: core.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: core.dir, ...CORE }, core.repo)
clause('clause 2u2 — in herdr-core with the leaked HERDR_*, start exits non-zero naming the missing herdr pane, the shim logs no call, and no tmpdir or orchestrator create line is written',
  rCore.code !== 0 && /no herdr pane/.test(rCore.err) && shimLog(core).length === 0 && !fs.existsSync(path.join(core.run, 'tmpdir')) &&
    !laneOf((() => { try { return fs.readFileSync(path.join(core.run, 'lane.log'), 'utf8') } catch { return '' } })(), 'orchestrator'), JSON.stringify([rCore, shimLog(core)]))
clause('clause 3u2 — without start: the herdr-core env carries HC_TERMINAL_ID, a TERM_PROGRAM other than herdr and the leaked HERDR_ENV=1, pane and workspace, and overrides the TUI the call harness adds for a pane',
  Boolean(CORE.HC_TERMINAL_ID) && CORE.TERM_PROGRAM !== 'herdr' && CORE.HERDR_ENV === '1' && Boolean(CORE.HERDR_PANE_ID) && Boolean(CORE.HERDR_WORKSPACE_ID) &&
    ({ ...TUI, ...CORE }).TERM_PROGRAM === 'ghostty', JSON.stringify(CORE))

clause('clause 2v — the header names a 30 s poll interval, a 10 minute ready limit and a 5 minute bridge expiry (WS-1)',
  POLL_MS === 30000 && READY_LIMIT_MS === 600000 && BRIDGE_EXPIRY_MS === 300000, JSON.stringify([POLL_MS, READY_LIMIT_MS, BRIDGE_EXPIRY_MS]))

// ---------------------------------------------------------------- clause 2: round-1 repairs

// WB13, WB14: an exit after a recovery is a new exit; an empty session value is no agent.
const again = fixture({ a: { session: null }, e: { session: '' } })
const wa = watcher(again)
polls(again, wa)
setPanes(again, { [again.pane.a]: { session: 'S-a' } }); polls(again, wa)
setPanes(again, { [again.pane.a]: { session: null } }); polls(again, wa)
clause('clause 2w — a pane that exits, recovers and exits again gives two exit lines; a pane whose agent session value is empty is an exit (E15-D11)',
  events(again).filter((e) => e.startsWith('exit a ')).length === 2 && events(again).filter((e) => e.startsWith('exit e ')).length === 1, show(again))

// WB2: a handle that is not a file gives no liveness, so no deadline.
const agents = fixture({ a: {} })
write(agents.record.a, ['- State: Open', `- wave: ${ago(600000)} seat s5 handle agent:abc123 deadline ${ago(60000)}`,
  `- wave: ${ago(600000)} seat s6 handle agent b77 (worktree wt/b) deadline ${ago(60000)}`, `- wave: ${ago(600000)} seat s7 handle a1b2c3 deadline ${ago(60000)}`,
  `- wave: ${ago(600000)} seat s8 handle docs deadline ${ago(60000)}`, ''].join('\n'))
polls(agents, watcher(agents), 3)
clause('clause 2x — a seat past its deadline whose handle names no readable file (an agent id in any form, or a directory) raises no deadline line: its liveness is unknown (E15-D12, D13)',
  events(agents).length === 0, show(agents))

// WB5: the stall title, exactly.
const titled = fixture({ a: {} })
fs.appendFileSync(path.join(titled.run, 'events.log'), `${new Date().toISOString()} unwoken orchestrator 2026-11-09T04:00:01.000Z\n`)
polls(titled, watcher(titled))
clause('clause 2y — the stall notification is titled `<name> run: orchestrator <word> by wake-all` and nothing more (E15-D238)',
  JSON.stringify(notes(titled).map((e) => e.argv.slice(2))) === JSON.stringify([[`${path.basename(titled.repo)} run: orchestrator unwoken by wake-all`, '--sound', 'request']]), JSON.stringify(notes(titled)))

// WB4: a restart mid-episode, and a stall line written while no watcher ran.
const mid = fixture({ a: {}, b: {} })
write(path.join(mid.run, 'limits.log'), limLine(1, 'a', 'account', RESET) + '\n')
polls(mid, watcher(mid))
fs.appendFileSync(path.join(mid.run, 'limits.log'), limLine(2, 'b', 'account', RESET) + '\n')
polls(mid, watcher(mid))
fs.appendFileSync(path.join(mid.run, 'events.log'), `${new Date().toISOString()} unfinished orchestrator 2026-11-09T04:00:01.000Z\n`)
polls(mid, watcher(mid), 2)
polls(mid, watcher(mid))
const midAccount = notes(mid).filter((e) => /account limit/.test(e.argv[2])).length
sleep(5)
fs.appendFileSync(path.join(mid.run, 'events.log'), `${new Date().toISOString()} woken a 2026-11-09T04:00:01.000Z\n`)
const afterWoken = watcher(mid)
fs.appendFileSync(path.join(mid.run, 'limits.log'), limLine(3, 'a', 'account', RESET) + '\n')
polls(mid, afterWoken)
fs.appendFileSync(path.join(mid.run, 'limits.log'), limLine(4, 'b', 'account', RESET) + '\n')
polls(mid, watcher(mid))
clause('clause 2z — a watcher restarted mid-episode sends no second account notification for a later account line, one restarted after a woken line notifies the next episode once and, restarted again within it, not twice, and a stall line written while none ran notifies once, a further restart none (E15-D231, D238)',
  midAccount === 1 && notes(mid).filter((e) => /account limit/.test(e.argv[2])).length === 2 && notes(mid).filter((e) => /orchestrator unfinished/.test(e.argv[2])).length === 1, JSON.stringify(notes(mid).map((e) => e.argv[2])))

// WB8: two limit lines with the same role and time are two lines.
const twin = fixture({ a: {} })
write(path.join(twin.run, 'limits.log'), [limLine(1, 'a', 'model', '-'), limLine(1, 'a', 'other', 'server_error')].join('\n') + '\n')
polls(twin, watcher(twin)); polls(twin, watcher(twin))
clause('clause 2aa — two limits.log lines with the same role and time each raise one event, and a restart raises neither again (E15-D227)',
  events(twin).filter((e) => e.startsWith('limit ')).length === 2, show(twin))

// WB9: the poll loop waits POLL_MS between polls.
const looped = fixture({ a: {} })
const waits = []
let loopPolls = 0
const counting = { poll: () => { loopPolls += 1 } }
process.env.SHIM_DIR = looped.dir
await lanewatch.watch?.(counting, async (ms) => { waits.push(ms); if (waits.length >= 2) throw new Error('stop') }).catch(() => {})
clause('clause 2ab — the watcher\'s loop polls, waits POLL_MS, polls again and waits POLL_MS again (WS-1)',
  typeof lanewatch.watch === 'function' && JSON.stringify(waits) === JSON.stringify([POLL_MS, POLL_MS]) && loopPolls === 2, JSON.stringify([waits, loopPolls]))

// WB3: two concurrent starts.
const duo = fixture({})
const duoEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: duo.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: duo.dir }
const duoR = await Promise.all([proc(['start'], duoEnv, duo.repo), proc(['start'], duoEnv, duo.repo)])
const creates = fs.readFileSync(path.join(duo.run, 'lane.log'), 'utf8').split('\n').filter((l) => / create orchestrator /.test(l))
clause('clause 2ad — two starts at once: one exits 0 and one non-zero, with one create line and one tab between them',
  duoR.filter((r) => r.code === 0).length === 1 && creates.length === 1 && shimLog(duo).filter((e) => e.argv[0] === 'tab').length === 1, JSON.stringify([duoR, creates.length, shimLog(duo).length]))
await proc(['stop'], duoEnv)

// WB6: a checkout path holding whitespace.
const spaced = path.join(tmp, 'with space', 'repo'); fs.mkdirSync(path.join(spaced, '.git'), { recursive: true })
const spacedRun = path.join(spaced, '.doctrine/records/orchestrate')
write(path.join(tmp, 'spaced-shim', 'shim.json'), JSON.stringify({ panes: {} })); write(path.join(tmp, 'spaced-shim', 'shim.log'), '')
const tabbed = path.join(tmp, 'with\ttab', 'repo'); fs.mkdirSync(path.join(tabbed, '.git'), { recursive: true })
const rTabbed = await proc(['start'], { DCTR_ROLE: 'orchestrator', DCTR_RUN: path.join(tabbed, '.doctrine/records/orchestrate'), HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: path.join(tmp, 'spaced-shim') }, tabbed)
const rSpaced = await proc(['start'], { DCTR_ROLE: 'orchestrator', DCTR_RUN: spacedRun, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: path.join(tmp, 'spaced-shim') }, spaced)
clause('clause 2ae — start from a checkout whose path holds a space, or a tab, refuses, writes no tmpdir or lane.log line, and calls herdr( zero times',
  rSpaced.code !== 0 && rTabbed.code !== 0 && !fs.existsSync(path.join(spacedRun, 'tmpdir')) && !fs.existsSync(path.join(spacedRun, 'lane.log')) && fs.readFileSync(path.join(tmp, 'spaced-shim', 'shim.log'), 'utf8') === '', JSON.stringify(rSpaced))

// WN3: stop signals only a watcher.
const imposter = fixture({ a: {} })
const sleeper = spawn('sleep', ['30'], { stdio: 'ignore' })
write(path.join(imposter.run, 'lanewatch.lock'), lockText(sleeper.pid))
const oldAt = (Date.now() - 10 * POLL_MS) / 1000; fs.utimesSync(path.join(imposter.run, 'lanewatch.lock'), oldAt, oldAt)
const rImp = await proc(['stop'], { DCTR_RUN: imposter.run, PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: imposter.dir })
sleep(200)
const impAlive = sleeper.exitCode === null && sleeper.signalCode === null
sleeper.kill('SIGKILL')
const deadHolder = fixture({ a: {} })
write(path.join(deadHolder.run, 'lanewatch.lock'), lockText(spawnSync('true').pid))
const rDeadStop = await proc(['stop'], { DCTR_RUN: deadHolder.run, PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: deadHolder.dir })
clause('clause 2af2 — stop on a fresh lock whose pid has exited signals nothing, exits 0 and removes the lock',
  rDeadStop.code === 0 && !fs.existsSync(path.join(deadHolder.run, 'lanewatch.lock')), JSON.stringify(rDeadStop))
clause('clause 2af — stop sends no signal to a pid whose lock the watcher has not renewed within its polls, and leaves its lock: a process that is not the watcher lives on, and stop exits non-zero (WN3, WB24)',
  impAlive && rImp.code !== 0 && lockPid(path.join(imposter.run, 'lanewatch.lock')) === String(sleeper.pid), JSON.stringify([rImp, impAlive]))

// Restarts between polls: each state event a previous watcher raised, its state unchanged, is not raised again; a
// state that cleared and came back is.
const rs = fixture({ dead: { session: null }, pz: {}, sx: { record: ON }, cx: { record: ON }, ry: {}, wv: {} })
fs.appendFileSync(rs.record.pz, '- State: Blocked. waits\n')
for (const r of ['sx', 'cx']) transcript(rs, r, [asst(ago(60000), 'working', { input_tokens: 150000 })])
bridge('S-sx', 300000, 2 * BRIDGE_EXPIRY_MS); bridge('S-cx', 300000)
transcript(rs, 'ry', [asst(ago(READY_LIMIT_MS + 60000), 'Handoff written.\nauto-cycle: ready')])
write(path.join(rs.wt.wv, 'w.out'), 'x'); fs.appendFileSync(rs.record.wv, `- wave: ${ago(600000)} seat s9 handle w.out deadline ${ago(60000)}\n`)
polls(rs, watcher(rs), 2)
const rsFirst = events(rs).filter((e) => !e.startsWith('stalled ')).sort()
polls(rs, watcher(rs), 2)
const rsAgain = events(rs).filter((e) => !e.startsWith('stalled ')).sort()
const rw = watcher(rs)
setPanes(rs, { [rs.pane.dead]: { session: 'S-dead' } }); polls(rs, rw)
setPanes(rs, { [rs.pane.dead]: { session: null } }); polls(rs, rw)
fs.appendFileSync(rs.record.pz, '- State: Open\n'); polls(rs, rw)
fs.appendFileSync(rs.record.pz, '- State: Blocked. waits\n'); polls(rs, rw)
bridge('S-sx', 100000); polls(rs, rw)
bridge('S-sx', 100000, 2 * BRIDGE_EXPIRY_MS); polls(rs, rw)
clause('clause 2ai — a watcher restarted between polls raises no exit, pause, deadline, ready, unknown-context or past-tier line again while its state holds; an exit, a pause and a stale bridge that clear and come back after the restart are each raised again',
  rsFirst.length === 6 && JSON.stringify(rsAgain) === JSON.stringify(rsFirst) && events(rs).filter((e) => e.startsWith('exit dead ')).length === 2 &&
  events(rs).filter((e) => e.startsWith('pause pz ')).length === 2 && events(rs).filter((e) => e === 'context sx S-sx unknown').length === 2, JSON.stringify([rsFirst, events(rs)]))

// ---------------------------------------------------------------- clause 2: round-2 repairs

// WB15: herdr refuses a typed line over 1024 bytes, and the shim does too; a start whose PATH is longer still starts.
const longPath = fixture({})
const LONG = `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin:${Array.from({ length: 12 }, (_, i) => `/nonexistent/${'x'.repeat(100)}${i}`).join(':')}`
const longEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: longPath.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: LONG, TMPDIR: T, SHIM_DIR: longPath.dir }
const rLong = await proc(['start'], longEnv, longPath.repo)
const longRun = shimLog(longPath).filter((e) => e.argv[1] === 'run')
const longHolder = lockPid(path.join(longPath.run, 'lanewatch.lock'))
await proc(['stop'], longEnv)
clause('clause 2aj — with a PATH over 1024 bytes start exits 0, its one pane run line is under 1024 bytes, and the watcher it ran holds the lock (WB15)',
  Buffer.byteLength(LONG) > 1024 && rLong.code === 0 && longRun.length === 1 && !longRun[0].failed && Buffer.byteLength(longRun[0].argv[3]) < 1024 && /^\d+$/.test(longHolder ?? ''),
  JSON.stringify([rLong, longRun, longHolder]))

// WB16: a start whose pane step fails undoes what it made.
const failing = fixture({})
setShimTop(failing, { failRun: true })
const failEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: failing.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: failing.dir }
const rFail = await proc(['start'], failEnv, failing.repo)
const failCalls = shimLog(failing).map((e) => e.argv.slice(0, 3).join(' '))
const failLeft = ['lanewatch.lock', 'lanewatch.start.lock', 'tmpdir'].filter((f) => fs.existsSync(path.join(failing.run, f)))
clause('clause 2ak — a start whose pane run fails exits 1 with one line naming herdr\'s error, closes the tab it made, and leaves no lock, no tmpdir and no create line (WB16)',
  rFail.code === 1 && rFail.err.split('\n').length === 1 && /^dctr-lanewatch: .*pane_send_failed/.test(rFail.err) && failCalls.at(-1) === 'tab close w5:t5' &&
  failLeft.length === 0 && !/ create orchestrator /.test(fs.readFileSync(path.join(failing.run, 'lane.log'), 'utf8')), JSON.stringify([rFail, failCalls, failLeft]))

// WB16: a start whose pane runs but whose watcher never takes the lock (no node on the pane's PATH) undoes it too.
const noNode = fixture({}), emptyDir = path.join(tmp, 'empty-path'); fs.mkdirSync(emptyDir)
const noNodeEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: noNode.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:${emptyDir}`, TMPDIR: T, SHIM_DIR: noNode.dir }
const rNoNode = await proc(['start'], noNodeEnv, noNode.repo)
const noNodeLeft = ['lanewatch.lock', 'lanewatch.start.lock', 'tmpdir'].filter((f) => fs.existsSync(path.join(noNode.run, f)))
clause('clause 2aq — a start whose watcher never takes the lock exits 1 with one line, closes its tab and leaves no lock, no tmpdir and no create line (WB16)',
  rNoNode.code === 1 && rNoNode.err.split('\n').length === 1 && /did not take/.test(rNoNode.err) && shimLog(noNode).at(-1)?.argv.join(' ') === 'tab close w5:t5' &&
  noNodeLeft.length === 0 && !/ create orchestrator /.test(fs.readFileSync(path.join(noNode.run, 'lane.log'), 'utf8')), JSON.stringify([rNoNode, noNodeLeft]))

// WB24: stop returns only once the watcher it signalled has released the lock, here a holder slow to exit.
const slowExit = fixture({})
const slowLock = path.join(slowExit.run, 'lanewatch.lock')
const slowHolder = spawn(process.execPath, ['-e', `const fs = require('fs'); fs.writeFileSync(${JSON.stringify(slowLock)}, 'pid ' + process.pid + '\\nns -\\ntoken \\n')
process.on('SIGTERM', () => setTimeout(() => { fs.rmSync(${JSON.stringify(slowLock)}); process.exit(0) }, 1500)); setInterval(() => {}, 1000)`], { stdio: 'ignore' })
for (let t = 0; t < 100 && !lockPid(slowLock); t++) sleep(50)
const rSlow = await proc(['stop'], { DCTR_RUN: slowExit.run, PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: slowExit.dir })
const slowGone = !fs.existsSync(slowLock)
slowHolder.kill('SIGKILL')
clause('clause 2ar — stop on a watcher that takes 1.5 s to exit after its signal returns 0 only once the lock is gone (WB24)',
  rSlow.code === 0 && slowGone, JSON.stringify([rSlow, slowGone]))

// WB17, WB18, WB19: a restart keys what it restores as the in-process sets do (the reviewer's three probes).
{
  const dl = fixture({ wv: {} }), dl2 = fixture({ wv: {} })
  for (const fx of [dl, dl2]) { write(path.join(fx.wt.wv, 'w.out'), 'x'); fs.appendFileSync(fx.record.wv, `- wave: ${ago(600000)} seat codex handle w.out deadline ${ago(60000)}\n`) }
  const a = watcher(dl); polls(dl, a, 2); const b = watcher(dl2); polls(dl2, b, 2)
  for (const fx of [dl, dl2]) { write(path.join(fx.wt.wv, 'w2.out'), 'y'); fs.appendFileSync(fx.record.wv, `- wave: ${ago(300000)} seat codex handle w2.out deadline ${ago(30000)}\n`) }
  polls(dl, watcher(dl), 2); polls(dl2, b, 2)
  clause('clause 2al — after a restart a later late seat of the same name on a new wave line is raised, as without the restart (WB17, E15-D12)',
    events(dl).length === 2 && events(dl).length === events(dl2).length, JSON.stringify([events(dl), events(dl2)]))

  const ry = fixture({ ry: {} }), ry2 = fixture({ ry: {} })
  for (const fx of [ry, ry2]) transcript(fx, 'ry', [asst(ago(READY_LIMIT_MS + 120000), 'Handoff written.\nauto-cycle: ready')])
  const c = watcher(ry); polls(ry, c, 2); const d = watcher(ry2); polls(ry2, d, 2)
  for (const fx of [ry, ry2]) transcript(fx, 'ry', [asst(ago(READY_LIMIT_MS + 120000), 'Handoff written.\nauto-cycle: ready'), asst(ago(READY_LIMIT_MS + 60000), 'again\nauto-cycle: ready')])
  polls(ry, watcher(ry), 2); polls(ry2, d, 2)
  clause('clause 2am — after a restart the same session ready again on a later entry is raised, as without the restart (WB18, E15-D107)',
    events(ry).filter((e) => e.startsWith('ready ')).length === 2 && events(ry).filter((e) => e.startsWith('ready ')).length === events(ry2).filter((e) => e.startsWith('ready ')).length, JSON.stringify([events(ry), events(ry2)]))

  const pz = fixture({ pz: {} })
  fs.appendFileSync(pz.record.pz, '- State: Blocked. waits\n'); polls(pz, watcher(pz))
  fs.appendFileSync(pz.record.pz, '- State: Open\n'); const e = watcher(pz); polls(pz, e)
  fs.appendFileSync(pz.record.pz, '- State: Blocked. waits\n'); polls(pz, e)
  clause('clause 2an — a pause that cleared while no watcher ran is raised again when it returns after the restart (WB19, E15-D105)',
    events(pz).filter((x) => x.startsWith('pause pz ')).length === 2, JSON.stringify(events(pz)))
}

// WB25: two stall lines in the same millisecond are two stalls, before a restart and after it.
const twinStall = fixture({ a: {} })
const sameMs = new Date().toISOString()
fs.appendFileSync(path.join(twinStall.run, 'events.log'), `${sameMs} unfinished orchestrator 2026-11-09T04:00:01.000Z\n${sameMs} unfinished orchestrator 2026-11-09T04:00:02.000Z\n`)
polls(twinStall, watcher(twinStall)); polls(twinStall, watcher(twinStall))
clause('clause 2ao — two unfinished lines naming the orchestrator in the same millisecond give two notifications, and a restart none more (WB25, E15-D238)',
  notes(twinStall).length === 2, JSON.stringify(notes(twinStall).map((e) => e.argv[2])))

// ---------------------------------------------------------------- clause 2: round-3 repairs

// WB31: a new pause with the same reason, written while no watcher ran, is raised after the restart.
const again2 = fixture({ pz: {} })
fs.appendFileSync(again2.record.pz, '- State: Blocked. waits\n'); polls(again2, watcher(again2))
fs.appendFileSync(again2.record.pz, '- State: Open\n- State: Blocked. waits\n'); polls(again2, watcher(again2))
clause('clause 2as — a Blocked state that cleared and was written again, the same words, while no watcher ran is raised again after the restart (WB31, E15-D105)',
  events(again2).filter((x) => x.startsWith('pause pz ')).length === 2, JSON.stringify(events(again2)))

// WB32: a restored exit whose first read after the restart fails is still held, so a later read raises nothing.
const blind = fixture({ dead: { session: null } })
polls(blind, watcher(blind))
setPanes(blind, { [blind.pane.dead]: { fail: true } }); const wb = watcher(blind); polls(blind, wb)
setPanes(blind, { [blind.pane.dead]: { fail: false } }); polls(blind, wb)
clause('clause 2at — an exit raised before a restart whose pane read fails on the first poll after it is not raised again when the next read shows it still exited (WB32, E15-D11)',
  events(blind).filter((x) => x.startsWith('exit dead ')).length === 1, JSON.stringify(events(blind)))

// WB36: a restored unknown context whose bridge is fresh at the first poll after the restart, then stale, is raised.
const ctx = fixture({ x: { record: ON } })
transcript(ctx, 'x', [asst(ago(60000), 'working', { input_tokens: 150000 })])
bridge('S-x', 300000, 2 * BRIDGE_EXPIRY_MS); polls(ctx, watcher(ctx))
bridge('S-x', 100000); const wc = watcher(ctx); polls(ctx, wc)
bridge('S-x', 100000, 2 * BRIDGE_EXPIRY_MS); polls(ctx, wc)
clause('clause 2au — a stale bridge raised before a restart, fresh at the first poll after it and stale again, is raised twice in all (WB36, E15-D109)',
  events(ctx).filter((x) => x === 'context x S-x unknown').length === 2, JSON.stringify(events(ctx)))

// WB37, M3: the run lock's own cases. A gate is removed once a break is done, so a second dead lock breaks too; a holder
// whose namespace is not this process's is never broken, whatever its pid.
{
  const { takeRunLock, releaseRunLock, ownsRunLock } = await import('./dctr-state.mjs')
  const dir = path.join(tmp, 'runlock'); fs.mkdirSync(dir)
  const lk = path.join(dir, 'r.lock'), dead = () => String(spawnSync('true').pid)
  write(lk, lockText(dead())); const first = takeRunLock(lk); releaseRunLock(lk)
  write(lk, lockText(dead())); const second = takeRunLock(lk); const secondOwns = ownsRunLock(lk); releaseRunLock(lk)
  clause('clause 2av — a dead holder\'s lock is broken and taken, and after its release a second dead holder\'s lock is broken and taken too (WB37)',
    first && second && secondOwns && !fs.existsSync(`${lk}.break`), JSON.stringify([first, second, secondOwns]))
  write(lk, `pid ${dead()}\nns pid:[elsewhere]@1\ntoken \n`)
  const foreign = takeRunLock(lk)
  clause('clause 2aw — a lock whose holder names another pid namespace is never broken, its pid dead here or not (M3)',
    !foreign && /elsewhere/.test(fs.readFileSync(lk, 'utf8')), JSON.stringify([foreign, fs.readFileSync(lk, 'utf8')]))
  fs.rmSync(lk)
  // WB30's bound: a holder that re-reads a lock no longer its own stops; the watcher's loop polls only while it holds.
  // Taken through takeRunLock, so it carries this process's pid namespace on any host (WB45).
  const tookOwn = takeRunLock(lk); const oldT = (Date.now() - 10 * POLL_MS) / 1000; fs.utimesSync(lk, oldT, oldT)
  const mine = ownsRunLock(lk), renewed = Date.now() - fs.statSync(lk).mtimeMs < 5000
  write(lk, lockText(spawn('sleep', ['5']).pid))
  let polled = 0
  // Bounded: a holds() that never turns false fails the clause after three polls instead of looping for ever.
  let asked = 0
  await lanewatch.watch({ poll: () => { polled += 1 } }, async () => {}, () => (++asked <= 3 && ownsRunLock(lk)))
  // A gate older than its limit is a breaker that died: the take that finds it removes it and refuses, the next breaks.
  write(lk, lockText(dead())); fs.mkdirSync(`${lk}.break`); const oldG = (Date.now() - 2 * 60000) / 1000; fs.utimesSync(`${lk}.break`, oldG, oldG)
  const throughOld = [takeRunLock(lk), takeRunLock(lk)]; releaseRunLock(lk)
  clause('clause 2bb — a dead holder\'s lock behind a gate older than its limit: the first take removes the gate and refuses, the second takes the lock (WB30)',
    JSON.stringify(throughOld) === '[false,true]', JSON.stringify(throughOld))
  clause('clause 2ax — ownsRunLock renews a lock naming this process; once the lock names another, the watcher\'s loop polls no more (WB30)',
    tookOwn && mine && renewed && polled === 0, JSON.stringify([tookOwn, mine, renewed, polled]))
}

// WB30: a running watcher whose lock comes to name another holder ends at its next poll.
{
  // stdout and stderr share one file, as they share the pane, so it holds what the pane shows in the order it shows it.
  const lost = fixture({ a: {} }), llock = path.join(lost.run, 'lanewatch.lock'), paneFile = path.join(lost.dir, 'pane.out')
  const paneFd = fs.openSync(paneFile, 'w')
  const w = spawn(process.execPath, [WATCH], { env: { ...SCRUBBED, DCTR_RUN: lost.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: lost.dir }, stdio: ['ignore', paneFd, paneFd] })
  fs.closeSync(paneFd)
  const paneText = () => { try { return fs.readFileSync(paneFile, 'utf8') } catch { return '' } }
  const ended = new Promise((r) => w.on('exit', (code) => r(code)))
  // The lock is taken away only once the watcher has written its first status row.
  for (let t = 0; t < 200 && !/last poll /.test(paneText()); t++) sleep(50)
  const statusFirst = /last poll /.test(paneText())
  const other = spawn('sleep', ['60'])
  write(llock, lockText(other.pid))
  const code = await Promise.race([ended, new Promise((r) => setTimeout(() => r('still running'), POLL_MS + 10000))])
  if (w.exitCode === null) w.kill('SIGKILL')
  const left = lockPid(llock)
  other.kill()
  const werr = paneText()
  clause('clause 2ba — a watcher whose lock comes to name another live holder ends within one poll, says so, and leaves that holder\'s lock (WB30)',
    code === 0 && /no longer names this watcher/.test(werr) && left === String(other.pid), JSON.stringify([code, werr, left]))
  // A row is what the pane shows between newlines: the text after its last carriage return.
  const endRow = werr.split('\n').map((p) => p.slice(p.lastIndexOf('\r') + 1)).find((r) => /no longer names this watcher/.test(r))
  clause('clause 2ba2 — the line that watcher ends with, after a status row, starts a row of its own in the pane and holds no status text (E15-D275)',
    statusFirst && endRow !== undefined && endRow.startsWith('dctr-lanewatch: ') && !endRow.includes('last poll'), JSON.stringify([statusFirst, endRow, werr]))
}

// WB33: start succeeds only on the watcher its own pane ran. Here that one cannot start (no node on its PATH) while a
// watcher launched directly takes the lock during the wait.
{
  const twin = fixture({}), emptyDir2 = path.join(tmp, 'empty-path-2'); fs.mkdirSync(emptyDir2)
  const twinEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: twin.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:${emptyDir2}`, TMPDIR: T, SHIM_DIR: twin.dir }
  const started = proc(['start'], twinEnv, twin.repo)
  sleep(1500)
  const direct = spawn(process.execPath, [WATCH], { env: { ...SCRUBBED, DCTR_RUN: twin.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: twin.dir }, stdio: 'ignore' })
  const rTwin = await started
  direct.kill('SIGKILL')
  clause('clause 2ay — a start whose own watcher never runs fails, though a watcher launched directly holds the lock during its wait (WB33)',
    rTwin.code === 1 && /did not take/.test(rTwin.err) && !/ create orchestrator /.test(fs.readFileSync(path.join(twin.run, 'lane.log'), 'utf8')), JSON.stringify(rTwin))
}

// WB34: stop says what it did: a dead holder's lock it could not take now (a fresh gate stands) is left, exit 1.
{
  const gated = fixture({})
  const glock = path.join(gated.run, 'lanewatch.lock')
  write(glock, lockText(spawnSync('true').pid)); fs.mkdirSync(`${glock}.break`)
  const rGated = await proc(['stop'], { DCTR_RUN: gated.run, PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: gated.dir })
  clause('clause 2az — stop on a dead holder\'s lock it cannot take now exits 1, says the lock is left, and leaves it (WB34)',
    rGated.code === 1 && /left/.test(rGated.err) && !/removed/.test(rGated.out) && fs.existsSync(glock), JSON.stringify(rGated))
}

// ---------------------------------------------------------------- clause 2: round-4 repairs

// WB46: an alarm ruled and fired again, a paused line resolved and written again, and a question answered and opened
// again, each with the same words while no watcher ran, are raised again after the restart (the reviewer's probe).
{
  const pa = fixture({ al: {}, pp: { record: ON }, qq: {} })
  fs.appendFileSync(pa.record.al, '- alarm: round fired 2026-11-09T09:00:00Z count 4\n')
  fs.appendFileSync(pa.record.pp, '- auto-cycle paused: session idle, waiting for you\n')
  fs.appendFileSync(pa.record.qq, '- question: Q1 opened 2026-11-09T09:00:00Z which way?\n'); polls(pa, watcher(pa))
  fs.appendFileSync(pa.record.al, '- ruling: R1 2026-11-09T09:10:00Z go on\n- alarm: round fired 2026-11-09T10:00:00Z count 8\n')
  fs.appendFileSync(pa.record.pp, '- auto-cycle: on cap 10 tier 200000\n- auto-cycle paused: session idle, waiting for you\n')
  fs.appendFileSync(pa.record.qq, '- question: Q1 answered 2026-11-09T09:10:00Z left\n- question: Q1 opened 2026-11-09T10:00:00Z which way?\n'); polls(pa, watcher(pa))
  const n = (r) => events(pa).filter((x) => x.startsWith(`pause ${r} `)).length
  clause('clause 2bc — a round alarm ruled and fired again while no watcher ran is raised again after the restart (WB46, E15-D105)', n('al') === 2, JSON.stringify(events(pa)))
  clause('clause 2bd — a paused line resolved by a later on line and written again, the same words, while no watcher ran is raised again after the restart (WB46, E15-D105)', n('pp') === 2, JSON.stringify(events(pa)))
  clause('clause 2be — a question answered and opened again, the same words, while no watcher ran is raised again after the restart (N3, E15-D105)', n('qq') === 2, JSON.stringify(events(pa)))
}

// WB44: the account event's command carries the plugin and run paths quoted, so each arrives whole through a POSIX
// shell when both hold spaces.
{
  const spacedRepo = path.join(tmp, 'acct space', 'repo'); fs.mkdirSync(path.join(spacedRepo, '.git'), { recursive: true })
  const sRun = path.join(spacedRepo, '.doctrine/records/orchestrate'); fs.mkdirSync(sRun, { recursive: true })
  write(path.join(sRun, 'limits.log'), limLine(1, 'a', 'account', RESET) + '\n'); write(path.join(sRun, 'lane.log'), '\n')
  const shimDir = path.join(tmp, 'acct-shim'); write(path.join(shimDir, 'shim.json'), JSON.stringify({ panes: {} })); write(path.join(shimDir, 'shim.log'), '')
  process.env.SHIM_DIR = shimDir
  createWatcher(sRun, { plugin: path.join(tmp, 'plug in'), out: () => {} }).poll()
  const line = fs.readFileSync(path.join(sRun, 'events.log'), 'utf8').split('\n').find((l) => / limit a account /.test(l)) ?? ''
  const cmd = line.split('roll, then run: ')[1] ?? ''
  const stubDir = path.join(tmp, 'argv-stub'), argvLog = path.join(tmp, 'argv.json')
  write(path.join(stubDir, 'node'), `#!${process.execPath}\nrequire('fs').writeFileSync(${JSON.stringify(argvLog)}, JSON.stringify(process.argv.slice(2)))\n`); fs.chmodSync(path.join(stubDir, 'node'), 0o755)
  spawnSync('/bin/sh', ['-c', cmd], { env: { PATH: `${stubDir}:/usr/bin:/bin` } })
  const got = fs.existsSync(argvLog) ? JSON.parse(fs.readFileSync(argvLog, 'utf8')) : null
  clause('clause 2bf — the account event\'s command, run through sh -c, hands node the plugin\'s dctr-send.mjs and the run whole, with both paths holding spaces (WB44, E15-D230)',
    JSON.stringify(got) === JSON.stringify([path.join(tmp, 'plug in', 'hooks/dctr-send.mjs'), 'wake-all', sRun]), JSON.stringify([cmd, got]))
}

let interleaveCounts = []
// The run lock under every schedule (WB20, WB22-WB24, WB29, WB30): contenders run takeRunLock, or stop's dead-holder
// path, in worker threads, each fs call on the lock a step the scheduler grants; a file write is two steps, its open and
// its write, so a reader can find it empty. A contender that entered then re-reads the lock (ownsRunLock), as a holder
// does before it acts. In the cases with a clock, one more step ages every file past the gate's limit, which is how a
// breaker stalls inside the gate. Every schedule is explored, those reaching the same state (the files, each
// contender's observations and whether the clock moved) once. Two contenders entering, or one entering and then re-reading
// the lock as lost, happens only in a schedule where the clock moved: that is the window ownsRunLock bounds. A contender that stalls is an unjudged ERROR, never a FAIL.
{
  const { Worker } = await import('node:worker_threads')
  const STATE = path.join(import.meta.dirname, 'dctr-state.mjs')
  const box = path.join(tmp, 'interleave'); fs.mkdirSync(box)
  const { RUN_LOCK_GATE_MS: GATE_MS } = await import(STATE)
  const lockPath = path.join(box, 'run.lock')
  const workerFile = path.join(tmp, 'contender.mjs')
  write(workerFile, `import { workerData } from 'node:worker_threads'
import fs from 'node:fs'
const { sab, id, n, statePath, box, pid, kind, watchPath } = workerData
const turn = new Int32Array(sab, 0, n), phase = new Int32Array(sab, 4 * n, n), result = new Int32Array(sab, 8 * n, n), go = new Int32Array(sab, 12 * n, 2), seen = new Int32Array(sab, 16 * n, n)
Object.defineProperty(process, 'pid', { value: pid })
const state = await import(statePath)
const owns = state.ownsRunLock ?? ((l) => { try { return fs.readFileSync(l + '/pid', 'utf8') === String(pid) } catch { return false } })
const { clearDeadLock } = kind === 'stop' ? await import(watchPath) : {}
const note = (t) => { let h = Atomics.load(seen, id); for (const c of t) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; Atomics.store(seen, id, h) }
const stop = () => { if (Atomics.load(go, 1)) throw new Error('abandoned') }
const gate = () => { stop(); Atomics.store(phase, id, 1); Atomics.notify(phase, id); while (Atomics.exchange(turn, id, 0) === 0) Atomics.wait(turn, id, 0); stop(); Atomics.store(phase, id, 0) }
const orig = {}
for (const m of ['mkdirSync', 'writeFileSync', 'readFileSync', 'renameSync', 'rmSync', 'statSync', 'utimesSync', 'chmodSync', 'linkSync', 'openSync', 'writeSync', 'closeSync']) orig[m] = fs[m]
// A stat's result enters the observation by what the code can judge from it: older than the gate's limit or not.
const seenAs = (m, v) => (m === 'readFileSync' ? String(v) : m === 'statSync' ? (Date.now() - v.mtimeMs > ${GATE_MS} ? 'old' : 'new') : 'ok')
const step = (m, p, f) => { gate(); try { const v = f(); note(m + ':' + seenAs(m, v) + ';'); return v } catch (e) { note(m + ':' + e.code + ';'); throw e } }
// A contender's own part file (<lock>.new.<pid>) is seen by no other until it is linked, so only the link is a step.
const shared = (p) => String(p).startsWith(box) && !String(p).includes('.new.')
for (const m of ['mkdirSync', 'readFileSync', 'renameSync', 'rmSync', 'statSync', 'utimesSync', 'chmodSync']) {
  fs[m] = function (p, ...rest) { return shared(p) ? step(m, p, () => orig[m].call(fs, p, ...rest)) : orig[m].call(fs, p, ...rest) }
}
fs.linkSync = function (from, to) { return shared(to) ? step('linkSync', to, () => orig.linkSync.call(fs, from, to)) : orig.linkSync.call(fs, from, to) }
// A write is its open, which makes the file empty, and then its bytes.
fs.writeFileSync = function (p, data, o) {
  if (!shared(p)) return orig.writeFileSync.call(fs, p, data, o)
  const fd = step('open', p, () => orig.openSync.call(fs, p, (typeof o === 'object' && o?.flag) || 'w'))
  try { step('write', p, () => orig.writeSync.call(fs, fd, String(data))) } finally { orig.closeSync.call(fs, fd) }
}
let at = 0
for (;;) {
  Atomics.wait(go, 0, at); at = Atomics.load(go, 0)
  let r
  try {
    if (kind === 'stop') { clearDeadLock(box + '/run.lock'); r = 2 }
    else r = state.takeRunLock(box + '/run.lock') ? (owns(box + '/run.lock') ? 1 : 4) : 2
  } catch { r = 3 }
  if (Atomics.load(go, 1)) r = 0
  Atomics.store(result, id, r); Atomics.store(phase, id, 2); Atomics.notify(phase, id)
}
`)
  const live = [spawn('sleep', ['300']), spawn('sleep', ['300']), spawn('sleep', ['300'])]
  const deadPid = String(spawnSync('true').pid)
  const files = () => {
    const out = []
    const walk = (d) => { for (const f of fs.readdirSync(d).sort()) { const p = path.join(d, f), rel = path.relative(box, p).replace(/\.dead\.(\d+)\.\d+/, '.dead.$1'); const st = fs.statSync(p), old = Date.now() - st.mtimeMs > GATE_MS ? '@old' : ''; if (st.isDirectory()) { out.push(rel + '/' + old); walk(p) } else out.push(`${rel}${old}=${fs.readFileSync(p, 'utf8')}`) } }
    walk(box); return out.join(',')
  }
  const plantDead = () => {
    // The lock's shape as the code under test writes it: a file from takeRunLock's link, a directory before it.
    const fileShape = typeof (await0.state.runLockHolder) === 'function'
    if (fileShape) fs.writeFileSync(lockPath, `pid ${deadPid}\nns -\ntoken \n`)
    else { fs.mkdirSync(lockPath); fs.writeFileSync(path.join(lockPath, 'pid'), deadPid) }
    const old = (Date.now() - 2 * GATE_MS) / 1000; fs.utimesSync(lockPath, old, old)
  }
  const await0 = { state: await import(STATE) }
  async function explore(N, initial, { kinds = [], clock = false } = {}) {
    const sab = new SharedArrayBuffer(4 * 5 * N)
    const turn = new Int32Array(sab, 0, N), phase = new Int32Array(sab, 4 * N, N), result = new Int32Array(sab, 8 * N, N), go = new Int32Array(sab, 12 * N, 2), seen = new Int32Array(sab, 16 * N, N)
    for (let i = 0; i < N; i++) Atomics.store(phase, i, 2)
    const workers = live.slice(0, N).map((p, id) => new Worker(workerFile, { workerData: { sab, id, n: N, statePath: STATE, box, pid: p.pid, kind: kinds[id] ?? 'take', watchPath: WATCH } }))
    await new Promise((r) => setTimeout(r, 500))
    const stalled = (t0) => { if (Date.now() - t0 > 30000) throw Object.assign(new Error('a contender stalled in the interleaving clause'), { unjudged: true }) }
    const settle = (id) => { const t0 = Date.now(); while (Atomics.load(phase, id) === 0) { stalled(t0); Atomics.wait(phase, id, 0, 50) } }
    const finished = (id) => { const t0 = Date.now(); while (Atomics.load(phase, id) !== 2) { stalled(t0); if (Atomics.load(phase, id) === 1) { Atomics.store(turn, id, 1); Atomics.notify(turn, id) } Atomics.wait(phase, id, Atomics.load(phase, id), 20) } }
    const age = () => { for (const f of fs.readdirSync(box)) { const old = (Date.now() - 600000) / 1000; fs.utimesSync(path.join(box, f), old, old) } }
    const visited = new Map(), bad = []
    let losses = 0
    try {
      const replay = (prefix) => {
        Atomics.store(go, 1, 1)
        for (let i = 0; i < N; i++) finished(i)
        fs.rmSync(box, { recursive: true, force: true }); fs.mkdirSync(box)
        if (initial === 'dead') plantDead()
        if (initial === 'torn') fs.writeFileSync(lockPath, '')
        for (let i = 0; i < N; i++) { Atomics.store(phase, i, 0); Atomics.store(result, i, 0); Atomics.store(turn, i, 0); Atomics.store(seen, i, 0) }
        Atomics.store(go, 1, 0); Atomics.add(go, 0, 1); Atomics.notify(go, 0)
        for (let i = 0; i < N; i++) settle(i)
        for (const id of prefix) {
          if (id === 'c') { age(); continue }
          Atomics.store(phase, id, 0); Atomics.store(turn, id, 1); Atomics.notify(turn, id); settle(id)
        }
      }
      const count = (prefix) => {
        if (bad.length) return 0   // one schedule that breaks the rule decides the clause
        replay(prefix)
        const enabled = []
        for (let i = 0; i < N; i++) if (Atomics.load(phase, i) === 1) enabled.push(i)
        const moved = prefix.includes('c')
        if (clock && !moved && enabled.length) enabled.push('c')
        const key = `${files()}|${Array.from(seen).join(',')}|${Array.from(phase).join(',')}|${Array.from(result).join(',')}|${moved}`
        if (visited.has(key)) return visited.get(key)
        let total = 0
        if (!enabled.length) {
          // Two contenders that both entered, or one that entered and re-read the lock as lost: only past the clock.
          const res = Array.from(result), entered = res.filter((r) => r === 1 || r === 4).length, lost = res.includes(4)
          if (entered > 1 || lost) { if (moved) losses += 1; else bad.push(prefix.join('')) }
          total = 1
        } else for (const id of enabled) total += count([...prefix, id])
        visited.set(key, total)
        return total
      }
      const schedules = count([])
      return { k: N, initial, kinds, clock, schedules, states: visited.size, losses, bad: bad.slice(0, 3), badCount: bad.length }
    } finally {
      Atomics.store(go, 1, 1)
      try { for (let i = 0; i < N; i++) finished(i) } catch { /* reported by the caller */ }
      for (const w of workers) await w.terminate()
    }
  }
  let runs = null, unjudged = null
  try {
    // Three on a dead holder's lock run with the clock, whose schedules include every one where it never moves.
    runs = [await explore(2, 'free'), await explore(2, 'dead'), await explore(3, 'free'), await explore(3, 'torn'),
      await explore(2, 'dead', { kinds: ['stop'] }), await explore(3, 'dead', { kinds: ['stop'] }), await explore(3, 'dead', { clock: true })]
  } catch (e) { if (e.unjudged) unjudged = e.message; else throw e }
  for (const p of live) p.kill()
  if (unjudged) { console.log(`ERROR  clause 2ap — unjudged: ${unjudged}`); bad++ } else {
    interleaveCounts = runs.map((r) => `${r.k} contenders${r.kinds.length ? ' (one stop)' : ''}${r.clock ? ' with a clock' : ''}, ${r.initial} lock: ${r.schedules} schedules, ${r.states} states${r.clock ? `, ${r.losses} where a holder re-reads the lock as lost` : ''}`)
    clause(`clause 2ap — the run lock under every schedule of two and of three contenders, stop's dead-holder path among them, writes torn in two, on a free lock, a dead holder's and a torn one, and a stalled breaker: two holders, or a holder that re-reads the lock as lost, only once the clock passed the gate's limit (${interleaveCounts.join('; ')}) (WB20, WB22-WB24, WB29, WB30)`,
      runs.every((r) => r.badCount === 0 && r.schedules > 1), JSON.stringify(runs))
  }
}

// E15-D278: a contender's gate takes a step only on a grant it consumes. Its own stop and gate lines, read from this
// file, run in one worker: the grant for its first gate is stored before it arrives, a notify carrying no grant is
// delivered to its second gate's wait, as from a main thread paused between storing a grant and notifying, and then
// one real grant is sent.
{
  const { Worker } = await import('node:worker_threads')
  const own = fs.readFileSync(import.meta.filename, 'utf8')
  const stopLine = /^const stop = .*$/m.exec(own)?.[0], gateLine = /^const gate = .*$/m.exec(own)?.[0]
  const sab = new SharedArrayBuffer(32)
  const turn = new Int32Array(sab, 0, 1), phase = new Int32Array(sab, 4, 1), go = new Int32Array(sab, 8, 2), steps = new Int32Array(sab, 16, 1)
  const w = new Worker(`const { workerData: sab } = require('node:worker_threads')
const id = 0, turn = new Int32Array(sab, 0, 1), phase = new Int32Array(sab, 4, 1), go = new Int32Array(sab, 8, 2), steps = new Int32Array(sab, 16, 1)
// Each wait on turn is counted as it is entered and as it returns, so the main thread sees when a notify has been handled.
const A = globalThis.Atomics, waits = new Int32Array(sab, 20, 2)
const Atomics = { load: A.load, store: A.store, notify: A.notify, exchange: A.exchange, wait: (a, ...r) => { if (a === turn) A.add(waits, 0, 1); const v = A.wait(a, ...r); if (a === turn) A.add(waits, 1, 1); return v } }
${stopLine}
${gateLine}
Atomics.wait(go, 0, 0)
gate(); Atomics.store(steps, 0, 1)
gate(); Atomics.store(steps, 0, 2)`, { eval: true, workerData: sab })
  const until = (f, ms) => { const t = Date.now() + ms; while (!f()) { if (Date.now() > t) return false; sleep(5) } return true }
  Atomics.store(turn, 0, 1)
  Atomics.store(go, 0, 1); Atomics.notify(go, 0)
  const parked = until(() => Atomics.load(steps, 0) === 1 && Atomics.load(phase, 0) === 1, 5000)
  const waits = new Int32Array(sab, 20, 2), returned = Atomics.load(waits, 1)
  const woke = until(() => Atomics.notify(turn, 0) > 0, 5000)
  // Judged once the worker has handled that notify: its wait returned, and it then stepped or waits again.
  const handled = until(() => Atomics.load(waits, 1) > returned && (Atomics.load(steps, 0) === 2 || Atomics.load(waits, 0) > Atomics.load(waits, 1)), 5000)
  const afterLate = Atomics.load(steps, 0)
  Atomics.store(turn, 0, 1); Atomics.notify(turn, 0)
  until(() => Atomics.load(steps, 0) === 2, 2000)
  const afterGrant = Atomics.load(steps, 0)
  await w.terminate()
  clause('clause 2ap2 — a contender\'s gate, given a notify with no grant pending at its second gate, takes no step, and takes one on the real grant after it (E15-D278)',
    Boolean(stopLine && gateLine) && parked && woke && handled && afterLate === 1 && afterGrant === 2, JSON.stringify({ parked, woke, handled, afterLate, afterGrant }))
}

// ---------------------------------------------------------------- clause 2: held messages and the launch file

// E15-D254: a pending marker the sender left for a role whose pane was not ready. b has none, as a send that nudged
// leaves it; c's read fails and n's pane has no agent session.
const hm = fixture({ a: { shim: { status: 'working' } }, b: {}, c: { shim: { fail: true } }, n: { session: null } })
const mark = (r, name) => write(path.join(hm.run, 'pending', r, name), '')
for (const r of ['a', 'c', 'n']) mark(r, 'X1.md')
const heldEvents = () => events(hm).filter((e) => e.startsWith('held '))
const whm = watcher(hm)
polls(hm, whm)
const hmBusy = heldEvents()
setPanes(hm, { [hm.pane.a]: { status: 'idle' } }); polls(hm, whm, 2)
const hmIdle = heldEvents()
polls(hm, watcher(hm), 2)
const hmRestart = heldEvents()
mark('a', 'X2.md'); polls(hm, whm, 2)
clause('clause 2bg — a role with a pending marker whose pane reads working raises no held event; once it reads idle, exactly one naming the role and the marker over two polls, none more after a restart, and one more for a new marker; a role with no marker, one whose read fails and one with no agent session, none (E15-D254)',
  hmBusy.length === 0 && JSON.stringify(hmIdle) === '["held a X1.md"]' && JSON.stringify(hmRestart) === JSON.stringify(hmIdle) &&
  JSON.stringify(heldEvents()) === '["held a X1.md","held a X2.md"]', show(hm))

// E15-D251: the orchestrator's launch line with a PATH over 1024 bytes.
const lo = fixture({})
const claudeStub = path.join(tmp, 'claude-stub'), claudeEnvLog = path.join(tmp, 'claude-env.log')
write(path.join(claudeStub, 'claude'), `#!/bin/sh\nenv > ${claudeEnvLog}\n`); fs.chmodSync(path.join(claudeStub, 'claude'), 0o755)
const LO_PATH = `${claudeStub}:${LONG}`
write(path.join(lo.run, 'model', 'orchestrator'), 'claude-opus-5-5\n')
const loEnv = { DCTR_ROLE: 'orchestrator', DCTR_CALLER: 'orchestrator', DCTR_RUN: lo.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: LO_PATH, TMPDIR: T, SHIM_DIR: lo.dir }
const rLo = await proc(['start'], loEnv, lo.repo)
await proc(['stop'], loEnv)
const loOrch = laneOf(fs.readFileSync(path.join(lo.run, 'lane.log'), 'utf8'), 'orchestrator')
if (loOrch) spawnSync('/bin/sh', ['-c', loOrch.launch], { env: {}, timeout: 20000 })
const envOf = (f) => (fs.existsSync(f) ? Object.fromEntries(fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {})
const loStarted = envOf(claudeEnvLog)
clause('clause 2bh — with a PATH over 1024 bytes start records the orchestrator\'s launch line as sh <run>/launch/orchestrator.sh, at most 1024 bytes, and that line run by sh -c in an empty environment starts claude with role, caller and run orchestrator\'s and the start call\'s PATH (E15-D251)',
  rLo.code === 0 && loOrch?.launch === `sh ${shq(path.join(lo.run, 'launch', 'orchestrator.sh'))}` && Buffer.byteLength(loOrch.launch) <= 1024 &&
  loStarted.DCTR_ROLE === 'orchestrator' && loStarted.DCTR_CALLER === 'orchestrator' && loStarted.DCTR_RUN === lo.run && loStarted.PATH === LO_PATH,
  JSON.stringify([rLo, loOrch, loStarted.DCTR_ROLE, loStarted.PATH === LO_PATH]))

// R1-N3: the same launch line with a claude that appends a tail line to the launch file it was started from, as a
// rewrite of that file while sh still reads it would. The env-logging claude is put back after.
const tailTarget = path.join(tmp, 'tail-target'), stubText = fs.readFileSync(path.join(claudeStub, 'claude'), 'utf8')
const tailStub = `#!/bin/sh\nf=$(/bin/cat ${shq(tailTarget)})\nprintf '\\n/usr/bin/touch %s\\n' "$f.tail" >> "$f"\n`
const runTail = (file, line) => {
  fs.writeFileSync(path.join(claudeStub, 'claude'), tailStub); fs.writeFileSync(tailTarget, file); fs.rmSync(`${file}.tail`, { force: true })
  try { const r = spawnSync('/bin/sh', ['-c', line], { env: {}, timeout: 20000 }); return { code: r.status, tail: fs.existsSync(`${file}.tail`), grew: fs.readFileSync(file, "utf8") } } finally { fs.writeFileSync(path.join(claudeStub, 'claude'), stubText) }
}
const loFile = path.join(lo.run, 'launch', 'orchestrator.sh'), loTail = loOrch ? runTail(loFile, loOrch.launch) : null
clause('clause 2bh2 — the orchestrator\'s launch file start writes, appended to by the claude it starts, runs nothing after claude exits (R1-N3)',
  loOrch?.launch === `sh ${shq(loFile)}` && loTail?.tail === false && /\/usr\/bin\/touch /.test(loTail.grew ?? ''), JSON.stringify([loOrch, loTail]))

// The orchestrator's launch file reads the mode file of the pane start runs in when it runs, never when it is written.
{
  const pm = fixture({}), pmPane = 'w0:pm'
  write(path.join(pm.run, 'model', 'orchestrator'), 'claude-opus-5-5\n')
  const env = { ...loEnv, DCTR_RUN: pm.run, SHIM_DIR: pm.dir, HERDR_PANE_ID: pmPane }
  clause('clause 2bi0 — every start before this one, the 2bh start included, made no config dir',
    rLo.code === 0 && !fs.existsSync(CFG), JSON.stringify([rLo.code, fs.existsSync(CFG)]))
  write(modeFile(pmPane), 'bypassPermissions\n')
  const r = await proc(['start'], env, pm.repo)
  await proc(['stop'], env)
  const file = (() => { try { return fs.readFileSync(path.join(pm.run, 'launch', 'orchestrator.sh'), 'utf8') } catch { return '' } })()
  clause('clause 2bi — start writes an orchestrator launch file whose claude command ends with launchFlags of its own pane\'s mode file, then its own arguments',
    r.code === 0 && / claude --model /.test(file) && file.trimEnd().endsWith(`${launchFlags(modeFile(pmPane))} "$@"`), JSON.stringify([r, file]))
  const argvLog = path.join(tmp, 'pm-argv.log')
  const argvRun = (line) => {
    fs.writeFileSync(path.join(claudeStub, 'claude'), `#!/bin/sh\nprintf '%s\\n' "$@" > ${shq(argvLog)}\n`); fs.rmSync(argvLog, { force: true })
    try { spawnSync('/bin/sh', ['-c', line], { env: {}, timeout: 20000 }); return fs.existsSync(argvLog) ? fs.readFileSync(argvLog, 'utf8').split('\n').filter(Boolean) : null } finally { fs.writeFileSync(path.join(claudeStub, 'claude'), stubText) }
  }
  const line = laneOf(fs.readFileSync(path.join(pm.run, 'lane.log'), 'utf8'), 'orchestrator')?.launch ?? 'false'
  const on = argvRun(line)
  write(modeFile(pmPane), 'default\n')
  const off = argvRun(line)
  fs.rmSync(modeFile(pmPane))
  const gone = argvRun(line)
  const resumed = argvRun(`${line} --resume S-1`)
  clause('clause 2bi3 — that launch line with --resume and a session id after it starts claude with those two words last, as wake-all\'s restart types it (L12)',
    JSON.stringify(resumed) === JSON.stringify(['--model', 'claude-opus-5-5', '--resume', 'S-1']), JSON.stringify([line, resumed]))
  clause('clause 2bi2 — that launch line starts claude with --permission-mode bypassPermissions while the mode file reads bypassPermissions, and, run again unchanged, with no permission flag once it reads default or is gone',
    JSON.stringify(on) === JSON.stringify(['--model', 'claude-opus-5-5', '--permission-mode', 'bypassPermissions']) &&
      JSON.stringify(off) === JSON.stringify(['--model', 'claude-opus-5-5']) && JSON.stringify(gone) === JSON.stringify(['--model', 'claude-opus-5-5']),
    JSON.stringify([line, on, off, gone]))
  clause('clause 3bi — without the watcher: the 2bi pane\'s mode file is gone after the clauses, and the argv stub logs the argv it is handed',
    !fs.existsSync(modeFile(pmPane)) && JSON.stringify(argvRun(`${shq(path.join(claudeStub, 'claude'))} a "b c"`)) === JSON.stringify(['a', 'b c']), '')
}

// ---------------------------------------------------------------- clause 2: what the watcher's own pane shows

// E15-D272 to D275. A row is what a terminal shows between newlines: the text after its last carriage return.
const paneRows = (out) => out.split('\n').map((p) => p.slice(p.lastIndexOf('\r') + 1)).filter(Boolean)
const STATUS_ROW = /^last poll (\S+) · (\d+) roles$/
const upRows = (out) => paneRows(out).filter((l) => / up /.test(l) && !Number.isNaN(Date.parse(l.split(' ')[0]))).map((l) => l.split(' ').slice(1).join(' '))
const fullEvents = (fx) => { try { return fs.readFileSync(path.join(fx.run, 'events.log'), 'utf8').split('\n').filter(Boolean) } catch { return [] } }
const LOUD = '>>> WAITING ON YOU: '
const { pausedLine, pauseReason, parseWakeLines, parseLimits, pauseCode, standingPauses, pausingStates } = await import('./dctr-lib.mjs')
const { parseRecord } = await import('./dctr-record.mjs')
/** The watcher run as start's pane runs it, its stdout read until its first status line, then ended by SIGTERM. */
function liveWatcher(fx) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [WATCH], { env: { ...SCRUBBED, DCTR_CALLER: 'watcher', DCTR_RUN: fx.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: fx.dir }, stdio: ['ignore', 'pipe', 'pipe'] })
    let o = ''
    c.stdout.on('data', (d) => { o += d; if (/last poll /.test(o)) c.kill('SIGTERM') })
    const kill = setTimeout(() => c.kill('SIGKILL'), 20000)
    c.on('close', (code, sig) => { clearTimeout(kill); resolve({ code, sig, out: o }) })
  })
}

{
  const up = fixture({ a: {}, b: {} })
  const live = await liveWatcher(up)
  const first = live.out.split('\n')[0]
  const wu = watcher(up)
  polls(up, wu)
  const once = upRows(up.out)
  polls(up, wu)
  const twice = upRows(up.out)
  fs.appendFileSync(path.join(up.run, 'lane.log'), `2026-11-09T09:10:00Z orchestrator create a w1:p9 ${up.wt.a} cd x\n2026-11-09T09:11:00Z orchestrator create c w1:p8 ${up.wt.a} cd x\n`)
  polls(up, wu)
  const later = upRows(up.out)
  const again = watcher(up); polls(up, again)
  clause('clause 2bj — the watcher\'s first line names its run and its 30 s poll interval, and each role\'s latest create line gets one `<ISO time> up <role> <pane>` line: at the first poll for those already there, at the poll that first reads a later one, never twice, and again from a watcher started anew (E15-D272)',
    first === `dctr-lanewatch: watching ${up.run}, polling every 30 s` && upRows(live.out).join('|') === `up a ${up.pane.a}|up b ${up.pane.b}` &&
      once.join('|') === `up a ${up.pane.a}|up b ${up.pane.b}` && twice.join('|') === once.join('|') &&
      later.join('|') === `${once.join('|')}|up a w1:p9|up c w1:p8` && upRows(up.out).join('|') === `up a w1:p9|up b ${up.pane.b}|up c w1:p8`,
    JSON.stringify([live, once, twice, later, up.out]))
}

{
  const ev = fixture({ a: { record: '- State: Blocked. waits on Q2\n' } })
  write(path.join(ev.run, 'inbox/r1.md'), 'done')
  const we = watcher(ev)
  polls(ev, we)
  const shown = paneRows(ev.out).filter((l) => !/ up /.test(l) && !l.startsWith(LOUD) && !STATUS_ROW.test(l))
  const raised = fullEvents(ev)
  const re = watcher(ev); polls(ev, re)
  write(path.join(ev.run, 'inbox/r2.md'), 'done'); polls(ev, re)
  const restartShown = paneRows(ev.out).filter((l) => !/ up /.test(l) && !STATUS_ROW.test(l))
  const newOne = fullEvents(ev).at(-1)
  clause('clause 2bk — every line the watcher appends to events.log reaches its pane byte for byte as it appends it, and a watcher started anew prints nothing for an event it does not raise again, and prints the next one it raises (E15-D273)',
    raised.length === 2 && JSON.stringify(shown) === JSON.stringify(raised) && restartShown.length === 1 && restartShown[0] === newOne && / report r2\.md$/.test(newOne),
    JSON.stringify([raised, shown, ev.out]))
}

// The loud fixture: lane a Blocked with an open question, p paused on a permission prompt, al on an alarm with no
// ruling, m paused idle (R8), an account and a model limit, a report, and wake-all's unwoken lines for the orchestrator
// and for a.
const loudFx = fixture({
  a: { record: '- State: Blocked. waits on Q1\n- question: Q1 opened 2026-11-09T09:00:00Z which way?\n' },
  p: { record: `- State: Open\n${pausedLine(pauseReason('R7'), 'S-p')}\n` },
  m: { record: `- State: Open\n${pausedLine(pauseReason('R8'), 'S-m')}\n` },
  al: { record: '- State: Open\n- alarm: round fired 2026-11-09T09:00:00Z count 4\n' },
})
const UNWOKEN_O = '2026-11-09T10:00:00.000Z unwoken orchestrator 2026-11-09T09:30:00Z', UNWOKEN_A = '2026-11-09T10:00:00.001Z unwoken a 2026-11-09T09:30:00Z'
write(path.join(loudFx.run, 'events.log'), `${UNWOKEN_O}\n${UNWOKEN_A}\n`)
write(path.join(loudFx.run, 'limits.log'), '2026-11-09T09:20:00Z a account 3am\n2026-11-09T09:21:00Z b model -\n')
write(path.join(loudFx.run, 'inbox/r1.md'), 'done')
{
  const wl = watcher(loudFx)
  polls(loudFx, wl)
  const rows = paneRows(loudFx.out), raised = fullEvents(loudFx).slice(2), text = (l) => l.split(' ').slice(1).join(' ')
  const loud = rows.filter((l) => l.startsWith(LOUD)).map((l) => l.slice(LOUD.length))
  const want = [...raised.filter((l) => / pause (a|p|al) /.test(l) || / limit a account /.test(l)).map(text), text(UNWOKEN_O)]
  // Each mark sits on the row after the line it marks: the event's own line, or the stall's notified line.
  const beside = rows.every((l, i) => !l.startsWith(LOUD) || (rows[i - 1] && (rows[i - 1].endsWith(l.slice(LOUD.length)) || / notified 0 unwoken$/.test(rows[i - 1]))))
  const re = watcher(loudFx); polls(loudFx, re)
  clause('clause 2bl — the pane marks with one `>>> WAITING ON YOU: ` line, beside its own, each pause but an R8 idle stop\'s (a Blocked state, a question, a permission prompt and an alarm), each account limit and each unwoken line naming the orchestrator it notifies, carrying that line\'s text; the idle pause, the model limit, the report, the notified line and a\'s unwoken line get none, and a watcher started anew marks nothing again (E15-D274)',
    want.length === 6 && raised.some((l) => / pause al .*alarm with no ruling$/.test(l)) && JSON.stringify([...loud].sort()) === JSON.stringify([...want].sort()) && beside &&
      raised.some((l) => / pause m /.test(l)) && raised.some((l) => / report r1\.md$/.test(l)) && raised.some((l) => / limit b model /.test(l)) && !loudFx.out.includes(LOUD),
    JSON.stringify([want, loud, rows]))
}

{
  const sf = fixture({ a: {}, b: {} })
  const ws = watcher(sf)
  let waits = 0
  const marks = []
  const t0 = Date.now()
  await lanewatch.watch(ws, async () => { marks.push(sf.out.length); if (++waits === 2) write(path.join(sf.run, 'inbox/r2.md'), 'done') }, () => waits < 3)
  const t1 = Date.now(), out = sf.out
  const quietPoll = out.slice(marks[0], marks[1]), eventPoll = out.slice(marks[1])
  const tail = out.split(/\r|\n/).at(-1), m = STATUS_ROW.exec(tail), report = fullEvents(sf).find((l) => / report r2\.md$/.test(l))
  const reportRow = paneRows(out).find((r) => report && r.includes(report))
  clause('clause 2bm — after each poll the pane gets one status line, `\\r` then `last poll <ISO time> · <n> roles` and no newline, so a quiet poll adds no row; a later line starts on a row of its own, holding no status text (E15-D275)',
    (out.match(/\r/g) ?? []).length === 3 && /^\rlast poll \S+ · 2 roles$/.test(quietPoll) && Boolean(m) && m[2] === '2' && Date.parse(m[1]) >= t0 && Date.parse(m[1]) <= t1 &&
      eventPoll.startsWith('\n') && reportRow === report && !out.endsWith('\n'),
    JSON.stringify([out, marks, report]))
}

// Each stall word wake-all writes, naming the orchestrator and naming a: one mark for each orchestrator line it notifies.
const STALLS = ['unwoken', 'unfinished', 'skip'].flatMap((word, i) => ['orchestrator', 'a'].map((r, j) =>
  `2026-11-09T10:0${i}:0${j}.000Z ${word} ${r} 2026-11-09T09:30:00Z${word === 'skip' ? ' no-agent' : ''}`))
const stallFx = fixture({ a: {} })
write(path.join(stallFx.run, 'events.log'), STALLS.join('\n') + '\n')
{
  const ws = watcher(stallFx)
  polls(stallFx, ws)
  const marks = stallFx.out.split('\n').map((p) => p.slice(p.lastIndexOf('\r') + 1)).filter((l) => l.startsWith(LOUD)).map((l) => l.slice(LOUD.length))
  const text = (l) => l.split(' ').slice(1).join(' ')
  const want = STALLS.filter((l) => l.split(' ')[2] === 'orchestrator').map(text)
  clause('clause 2bl2 — an unwoken, an unfinished and a skip line naming the orchestrator each get one `>>> WAITING ON YOU: ` line carrying that line\'s own text, and the same three naming a none (E15-D274)',
    want.length === 3 && JSON.stringify(marks) === JSON.stringify(want), JSON.stringify([want, marks]))
}

{
  // Through the exports: a watcher whose lock check ends its loop after one poll, then its endRow, as the watcher process
  // calls it before its ending line; and one whose loop ends before any poll, so no status row is open.
  const er = fixture({ a: {} }), we = watcher(er)
  let asks = 0
  await lanewatch.watch(we, async () => {}, () => ++asks <= 1)
  const afterWatch = er.out
  we.endRow?.()
  const none = fixture({ a: {} }), wn = watcher(none)
  await lanewatch.watch(wn, async () => {}, () => false)
  wn.endRow?.()
  clause('clause 2ba3 — through createWatcher\'s out, a watcher whose lock check ended its loop after a poll ends its open status row with one newline when endRow is called, and one that never polled writes nothing (E15-D275)',
    /\rlast poll \S+ · 1 roles$/.test(afterWatch) && er.out === `${afterWatch}\n` && none.out === '', JSON.stringify([afterWatch, er.out, none.out]))
}

// ---------------------------------------------------------------- clause 3: the fixtures carry it

{
  // The pane clauses' fixtures, without the watcher: m's paused line is an R8 idle stop and p's is not, the seeded lines
  // are wake-all stall lines for the orchestrator and for a, and limits.log holds one account and one model line.
  const reason = (r) => standingPauses(parseRecord(fs.readFileSync(loudFx.record[r], 'utf8')).entries).map((x) => pauseCode(x.reason))
  const wake = parseWakeLines(`${UNWOKEN_O}\n${UNWOKEN_A}\n`), lim = parseLimits(fs.readFileSync(path.join(loudFx.run, 'limits.log'), 'utf8'))
  clause('clause 3h — without the watcher: the loud fixture\'s m record stands paused on R8 and p\'s on R7, al\'s shows a round alarm with no ruling, its two seeded lines are unwoken lines naming the orchestrator and a, and its limits.log reads one account and one model line',
    JSON.stringify(reason('m')) === '["R8"]' && JSON.stringify(reason('p')) === '["R7"]' && pausingStates(parseRecord(fs.readFileSync(loudFx.record.al, 'utf8')).entries).alarm === 'round' &&
      JSON.stringify(wake.map((w) => [w.word, w.role, w.index])) === '[["unwoken","orchestrator",0],["unwoken","a",1]]' && JSON.stringify(lim.map((l) => l.kind)) === '["account","model"]',
    JSON.stringify([reason('m'), reason('p'), wake, lim]))
}

{
  // 2bh2's stub, without start: sh runs what it appends to a launch file whose command has no exec, and not otherwise.
  const dir = path.join(tmp, 'tail-proof'); fs.mkdirSync(dir)
  const plain = path.join(dir, 'plain.sh'), execd = path.join(dir, 'exec.sh')
  fs.writeFileSync(plain, `cd ${shq(dir)} && env PATH=${shq(LO_PATH)} claude\n`)
  fs.writeFileSync(execd, `cd ${shq(dir)} && exec env PATH=${shq(LO_PATH)} claude\n`)
  const p = runTail(plain, `sh ${shq(plain)}`), e = runTail(execd, `sh ${shq(execd)}`)
  clause('clause 3g2 — without the watcher: sh runs the line 2bh2\'s claude appends to a launch file whose command has no exec, and not to one whose command is exec\'d',
    p.tail === true && e.tail === false && /\/usr\/bin\/touch /.test(e.grew ?? ''), JSON.stringify([p, e]))
}

{
  const fx = fixture({ a: { shim: { status: 'working' } } })
  process.env.SHIM_DIR = fx.dir
  const g = spawnSync(path.join(bin, 'herdr'), ['pane', 'get', fx.pane.a], { encoding: 'utf8', env: { ...process.env } })
  const stubLog = path.join(tmp, 'claude-env-proof.log')
  const proof = spawnSync('/bin/sh', ['-c', `${shq(path.join(claudeStub, 'claude'))}; cp ${shq(claudeEnvLog)} ${shq(stubLog)}`], { env: { PATH: LO_PATH } })
  clause('clause 3g — without the watcher: the held fixture\'s working pane reads working, its markers lie under <run>/pending/ with nothing under <run>/held/, the claude stub logs the PATH it was started with, and PATH=<that PATH> alone is over 1024 bytes',
    JSON.parse(g.stdout).result.pane.agent_status === 'working' && JSON.stringify(fs.readdirSync(path.join(hm.run, 'pending', 'a')).sort()) === '["X1.md","X2.md"]' && !fs.existsSync(path.join(hm.run, 'held')) &&
    proof.status === 0 && envOf(stubLog).PATH === LO_PATH && Buffer.byteLength(`PATH=${shq(LO_PATH)}`) > 1024, JSON.stringify([g.stdout, proof.status, envOf(stubLog).PATH === LO_PATH]))
}

{
  const fx = fixture({ dead: { session: null }, gone: { shim: { fail: true } }, blank: { shim: { empty: true } }, up: {} })
  process.env.SHIM_DIR = fx.dir
  const get = (r) => spawnSync(path.join(bin, 'herdr'), ['pane', 'get', fx.pane[r]], { encoding: 'utf8', env: { ...process.env } })
  const d = get('dead'), g = get('gone'), b = get('blank'), u = get('up')
  const nt = spawnSync(path.join(bin, 'herdr'), ['notification', 'show', 't'], { encoding: 'utf8', env: { ...process.env } })
  let jsonNote = true; try { JSON.parse(nt.stdout) } catch { jsonNote = false }
  clause('clause 3a — without the watcher: the shim reports no agent session for a null one, exits 1 for a failing pane, prints {} for an empty one, names the session of a live one, and answers a notification with text that does not parse',
    d.status === 0 && !JSON.parse(d.stdout).result.pane.agent_session && g.status === 1 && b.stdout.trim() === '{}' &&
    JSON.parse(u.stdout).result.pane.agent_session.value === 'S-up' && !jsonNote, JSON.stringify([d.stdout, g.status, b.stdout, u.stdout, nt.stdout]))
}
{
  const size = (s) => fs.statSync(path.join(waves.wt.a, `${s}.out`)).size
  const rec = fs.readFileSync(waves.record.a, 'utf8')
  const dl = [...rec.matchAll(/seat (s\d) handle \S+(?: deadline (\S+))?/g)].map((m) => [m[1], m[2] ? Date.parse(m[2]) : null])
  clause('clause 3b — without the watcher: s1 and s2 are past their deadlines, s3 has none, s4\'s is ahead; s1\'s handle never grew while s2\'s did; the old transcript\'s ready line was past the ready limit when written and the young one within it',
    dl[0][1] < Date.now() && dl[1][1] < Date.now() && dl[2][1] === null && dl[3][1] > Date.now() && size('s1') === 1 && size('s2') === 9 &&
    heldWritten - Date.parse(JSON.parse(fs.readFileSync(path.join(held.dir, 'old.jsonl'), 'utf8')).timestamp) > READY_LIMIT_MS &&
    heldWritten - Date.parse(JSON.parse(fs.readFileSync(path.join(held.dir, 'young.jsonl'), 'utf8')).timestamp) < READY_LIMIT_MS, JSON.stringify(dl))
}
clause('clause 3c — without the watcher: 150,000 plus the 65,000 handoff cost is 215,000, above 205,000 and below 216,000; the stale bridge file is older than the expiry and the fresh one younger; the twin\'s record warns S-w',
  150000 + 65000 === 215000 && 205000 < 215000 && 216000 > 215000 && Date.now() - fs.statSync(bridgeFile('S-x')).mtimeMs > BRIDGE_EXPIRY_MS &&
  yWritten - fs.statSync(bridgeFile('S-y')).mtimeMs < BRIDGE_EXPIRY_MS && /warned S-w/.test(fs.readFileSync(tier.record.w, 'utf8')), 'fixture arithmetic or files wrong')
clause('clause 3c2 — without the watcher: the stall fixture\'s own record carries a warned line naming S-own, and its other record one naming S-gone and none naming S-other (#135)',
  /^- auto-cycle: warned S-own /m.test(fs.readFileSync(unw.record.own, 'utf8')) && /^- auto-cycle: warned S-gone /m.test(fs.readFileSync(unw.record.other, 'utf8')) &&
  !/warned S-other\b/.test(fs.readFileSync(unw.record.other, 'utf8')) && !/warned/.test(fs.readFileSync(unw.record.none, 'utf8')), 'stall fixture records wrong')
clause('clause 3d — without the watcher: the reader fixture\'s lane.log names w1:p1, whose pane has an agent session, while w7:p7 has none',
  /create a w1:p1 /.test(fs.readFileSync(path.join(viaReader.run, 'lane.log'), 'utf8')) &&
  JSON.parse(fs.readFileSync(path.join(viaReader.dir, 'shim.json'), 'utf8')).panes['w1:p1'].session === 'S-a' &&
  JSON.parse(fs.readFileSync(path.join(viaReader.dir, 'shim.json'), 'utf8')).panes['w7:p7'].session === null, 'reader fixture wrong')

{
  const fx = fixture({})
  process.env.SHIM_DIR = fx.dir
  const runLine = (line) => spawnSync(path.join(bin, 'herdr'), ['pane', 'run', 'w9:p9', line], { encoding: 'utf8', env: { ...process.env, PATH: '/usr/bin:/bin' } })
  const over = runLine(`true ${'x'.repeat(1100)}`), under = runLine('true')
  clause('clause 3e — without the watcher: the shim refuses a pane run line of 1105 bytes with herdr\'s pane_send_failed error and runs a short one',
    over.status === 1 && /pane_send_failed/.test(over.stderr) && /1105-byte line/.test(over.stderr) && under.status === 0, JSON.stringify([over.status, over.stderr, under.status]))
}

{
  const e = path.join(tmp, 'empty-path')
  const found = spawnSync('/bin/sh', ['-c', 'command -v node'], { env: { PATH: e }, encoding: 'utf8' })
  clause('clause 3f — without the watcher: the empty directory 2aq puts on the pane\'s PATH holds no node, on any host',
    fs.readdirSync(e).length === 0 && found.status !== 0, JSON.stringify([fs.readdirSync(e), found.status, found.stdout]))
}

{
  // 2ba2's instrument, without the watcher: two writers on one file descriptor keep their order, so a line on stderr
  // after a status row with no newline shares its row.
  const f = path.join(tmp, 'shared-fd.out'), fd = fs.openSync(f, 'w')
  spawnSync('/bin/sh', ['-c', "printf '\\rlast poll x · 1 roles'; printf 'dctr-lanewatch: it ends\\n' >&2"], { stdio: ['ignore', fd, fd] })
  fs.closeSync(fd)
  const shared = fs.readFileSync(f, 'utf8').split('\n').map((p) => p.slice(p.lastIndexOf('\r') + 1))
  clause('clause 3i — without the watcher: a line written to stderr after a status row with no newline, on the descriptor stdout shares, lands on the status row',
    shared[0] === 'last poll x · 1 rolesdctr-lanewatch: it ends', JSON.stringify(shared))
}

{
  // 2bl2's fixture, without the watcher: its six lines are wake-all stall lines, each of the three words once naming the
  // orchestrator and once naming a.
  const parsed = parseWakeLines(fs.readFileSync(path.join(stallFx.run, 'events.log'), 'utf8'))
  clause('clause 3j — without the watcher: the 2bl2 events.log reads as an unwoken, an unfinished and a skip line naming the orchestrator and the same three naming a',
    JSON.stringify(parsed.map((w) => `${w.word} ${w.role}`)) === JSON.stringify(['unwoken orchestrator', 'unwoken a', 'unfinished orchestrator', 'unfinished a', 'skip orchestrator', 'skip a']),
    JSON.stringify(parsed))
}

process.exit(bad ? 1 : 0)
