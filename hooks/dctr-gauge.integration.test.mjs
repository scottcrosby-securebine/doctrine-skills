// node:test suite driving hooks/dctr-gauge.mjs, the context gauge, as hooks.json runs it: one `node` process per batch,
// its payload on stdin, under a TMPDIR this file makes and removes, with a tripwire `herdr` first on PATH that the
// gauge must never exec (SC1). The Claude Code cases (the port of the deleted hooks/dctr-gauge.selftest.mjs's clause 2,
// plus 2j2 and 2t) run over fixture trees of a memory file, a handoff, a record, a transcript, a bridge file and, for
// 2t, a planted latch; the Codex cases (the gauge clauses of hooks/dctr-codex.hooks.selftest.mjs, 1b to 1b10, 2b and
// 1f's PostToolUse run) run on the real Codex PostToolUse payloads and rollouts of dctr-codex.fixtures.mjs, with an
// inherited CLAUDE_PROJECT_DIR naming another directory. Tests named 3d to 3k, 3w, and codex 3c, 3d, prove the fixtures
// carry what the cases rest on, without running the gauge. Each old clause's conjuncts are asserted one by one, after
// the same runs as in the old clause. Tests share the trees and run in file order, and a test that reads state an earlier test made first throws a plain Error, never an assertion, when that setup did not complete. latchOf returns null for a missing
// latch file and throws on any other read error or on bad JSON; no helper turns a read error into a value. Every child runs under a timeout that kills it with SIGKILL, and a child that times out or fails
// to spawn throws its error rather than failing an assertion. Every module-scope table, emptied, trips a test. Titles
// name the cases each test runs and the outcome it asserts.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { HANDOFF_COST_TOKENS, gaugeContext } from './dctr-usage.mjs'
import { stateDir } from './dctr-state.mjs'
import { bridgeFile } from './dctr-bridge.mjs'
import * as F from './dctr-codex.fixtures.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-gauge-int-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
process.env.TMPDIR = tmp

const hook = path.join(import.meta.dirname, 'dctr-gauge.mjs')
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
// The shim writes its marker beside itself, the path taken from its own $0 with no command and no environment, so a
// caller that filters the env still fires it; the path is never shell source.
const SHIM = '#!/bin/sh\n: > "${0%/*}/herdr-was-called"\nexit 0\n'
const herdrShim = path.join(bin, 'herdr')
const tripwire = path.join(bin, 'herdr-was-called')
fs.writeFileSync(herdrShim, SHIM)
fs.chmodSync(herdrShim, 0o755)
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const LIMIT = { timeout: 30000, killSignal: 'SIGKILL' }
// spawnSync under LIMIT; a timeout, a failed spawn or a child killed by a signal throws, so none is read as an assertion's failure.
const sp = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { ...opts, ...LIMIT })
  if (r.error) throw r.error
  if (r.signal) throw new Error(`${cmd} was killed by ${r.signal}`)
  return r
}
// A table's rows, failing when the table is emptied.
const rows = (t) => { assert.ok(t.length > 0, 'the table is empty'); return t }
// The setup steps that completed. A test that reads state an earlier test made calls need() first, which throws a plain
// Error naming the missing step, so a broken tree is never judged by an assertion.
const done = new Set()
const need = (...steps) => { for (const s of steps) if (!done.has(s)) throw new Error(`prerequisite setup ${s} did not complete`) }

// ---------------------------------------------------------------- transcript fixtures, in the probed shape

let seq = 0
const entry = (used, { uuid = `u${++seq}` } = {}) => JSON.stringify({
  parentUuid: null, isSidechain: false, type: 'assistant', uuid, timestamp: `2026-09-23T12:00:${String(seq % 60).padStart(2, '0')}.000Z`,
  message: { id: 'msg_1', role: 'assistant', usage: { input_tokens: used === 0 ? 0 : 2, cache_creation_input_tokens: used === 0 ? 0 : 1000, cache_read_input_tokens: used === 0 ? 0 : used - 1002, output_tokens: 10 } },
})
const user = () => JSON.stringify({ type: 'user', uuid: `u${++seq}`, isSidechain: false, message: { role: 'user', content: 'x' } })
// The lines given, nested arrays flattened, each ending in a newline.
const lines = (...ls) => ls.flat(Infinity).join('\n') + '\n'
const W = 200000

// ---------------------------------------------------------------- Claude Code fixture trees and the run

const P = (more = {}) => ({ hook_event_name: 'PostToolBatch', session_id: 's', transcript_path: '/t.jsonl', cwd: '/p', tool_calls: [], ...more })
const memoryText = (handoff) => ['# Session memory', '', '## Next Session Kickoff', `handoff: ${handoff} | state: open`, 'Pick up the phase.', ''].join('\n')
const handoffText = (record) => ['supersedes: none', 'phase: `e8-fixture`, state: Open', `record: \`${record}\``, 'wrapper: doctrine-code', '', '# Handoff', ''].join('\n')
const recordText = (state, cycle) => ['# e8-fixture record', 'Wrapper: doctrine-code', '', '- State: Open', ...cycle, `- State: ${state}`, ''].join('\n')

function fixture(name, { state = 'Open', cycle = ['- auto-cycle: on cap 10 tier 120000'], memory = true } = {}) {
  const proj = path.join(tmp, name)
  const recordAbs = path.join(proj, '.doctrine/records/r.md')
  if (memory) write(path.join(proj, 'SESSION_MEMORY.md'), memoryText('docs/handoffs/h.md'))
  write(path.join(proj, 'docs/handoffs/h.md'), handoffText('.doctrine/records/r.md'))
  write(recordAbs, recordText(state, cycle))
  return { proj, recordAbs, transcript: path.join(proj, 't.jsonl') }
}
const bridge = (sessionId, window = W, other = null) => write(bridgeFile(sessionId), JSON.stringify({ session_id: other || sessionId, window, used: null, pct: null, t: Date.now() }))
const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: tmp }
delete env.CLAUDE_PROJECT_DIR
// One gauge batch: the payload on stdin under hookEnv, through sp, its stdout parsed where it is JSON.
const fire = (payload, hookEnv) => {
  const r = sp(process.execPath, [hook], { input: JSON.stringify(payload), env: hookEnv, encoding: 'utf8' })
  // Stdout that is not JSON throws here: no catch turns it into an assertion's verdict.
  const j = r.stdout ? JSON.parse(r.stdout) : null
  return { code: r.status, out: r.stdout, err: r.stderr, ctx: j?.hookSpecificOutput?.additionalContext || '', j }
}
const run = (f, sessionId, more = {}) => fire(P({ session_id: sessionId, transcript_path: f.transcript, cwd: f.proj, ...more }), env)
const warnedLines = (f) => fs.readFileSync(f.recordAbs, 'utf8').split('\n').filter((l) => /^- auto-cycle: warned /.test(l))
const latchFile = (sid) => path.join(stateDir(sid), 'gauge.json')
// The session's latch, or null when the file does not exist; any other error (EACCES, bad JSON) throws.
const latchOf = (sid) => {
  let text
  try { text = fs.readFileSync(latchFile(sid), 'utf8') } catch (e) { if (e.code === 'ENOENT') return null; throw e }
  return JSON.parse(text)
}
const isWarning = (r) => r.ctx.includes('auto-cycle: ready')
const CFG = 'configuration error: the auto-cycle tier set in the record is above 90% of the window, not a reading of context use'

// ---------------------------------------------------------------- clause 2: the hook end to end

// E8-D4: below, crossing, second crossing, a new session id.
const main = fixture('main')
let m1, w1, l1, m2, m3
test('2a: main, tier 120000, a first reading of 10000: exit 0, nothing on stdout, no warned line, a latch for sess-1 with first reading 10000', () => {
  bridge('sess-1')
  write(main.transcript, lines(user(), entry(10000)))
  m1 = run(main, 'sess-1')
  w1 = warnedLines(main).length; l1 = latchOf('sess-1')
  done.add('2a')
  assert.equal(m1.code, 0, m1.err)
  assert.equal(m1.out, '')
  assert.equal(w1, 0)
  assert.equal(l1?.session_id, 'sess-1')
  assert.equal(l1?.firstUsed, 10000)
})

test('2b: main, a reading of 130000 past tier 120000: one PostToolBatch object carrying the warning (additionalContext whole as gaugeContext gives it for 130000 of 200000 at tier 120000, no facts) and the systemMessage auto-cycle warning at 130000 tokens of a 200000-token window, tier 120000, and the one line - auto-cycle: warned sess-1 120000', () => {
  need('2a')
  fs.appendFileSync(main.transcript, lines(user(), entry(130000), entry(130000)))
  m2 = run(main, 'sess-1')
  done.add('2b')
  assert.equal(m2.code, 0, m2.err)
  assert.equal(m2.j?.hookSpecificOutput?.hookEventName, 'PostToolBatch')
  assert.ok(isWarning(m2), m2.out)
  assert.equal(typeof m2.j?.systemMessage, 'string')
  assert.ok(m2.ctx.includes('130000'))
  assert.equal(warnedLines(main).length, 1)
  assert.equal(warnedLines(main)[0], '- auto-cycle: warned sess-1 120000')
  assert.deepEqual(m2.j, {
    hookSpecificOutput: { hookEventName: 'PostToolBatch', additionalContext: gaugeContext({ warn: true, used: 130000, window: W, tier: 120000, tierText: '120000', facts: [] }) },
    systemMessage: 'dctr gauge: auto-cycle warning at 130000 tokens of a 200000-token window, tier 120000',
  })
})

test('2c: main, the third batch in sess-1, a reading of 140000 (the second past the tier): no second warning, the record\'s warned lines still the one line - auto-cycle: warned sess-1 120000, the latch warned', () => {
  need('2b')
  fs.appendFileSync(main.transcript, lines(user(), entry(140000)))
  m3 = run(main, 'sess-1')
  done.add('2c')
  assert.equal(m3.code, 0, m3.err)
  assert.ok(!isWarning(m3), m3.out)
  assert.equal(warnedLines(main).length, 1)
  assert.equal(latchOf('sess-1')?.warned, true)
  // Old clause 2b's literal read the record after this batch.
  assert.deepEqual(warnedLines(main), ['- auto-cycle: warned sess-1 120000'])
})

test('2c2: main, after the sess-1 crossing: the latch records warnedAt as a finite time no later than now', () => {
  need('2c')
  assert.ok(Number.isFinite(latchOf('sess-1')?.warnedAt), JSON.stringify(latchOf('sess-1')))
  assert.ok(latchOf('sess-1').warnedAt <= Date.now())
})

// E8-D21: a seat's batch carries agent_id and the PARENT's session id; it touches nothing. The parent is not yet
// warned and the seat's batch reads past the tier, so admitting it would warn; the last run below shows that.
test('2d: seat-parent past the tier on an unwarned parent, and seat-fresh: a seat batch (agent_id a123, a124) prints nothing, writes no warned line and no seat latch, leaves the parent latch byte-identical, a123\'s stderr says gauge skipped; the same batch admitted warns', () => {
  const par = fixture('seat-parent')
  bridge('sess-p')
  write(par.transcript, lines(user(), entry(10000)))
  const p1 = run(par, 'sess-p')
  fs.appendFileSync(par.transcript, lines(user(), entry(160000)))
  const parLatchFile = path.join(stateDir('sess-p'), 'gauge.json')
  const latchBefore = fs.readFileSync(parLatchFile, 'utf8')
  const s1 = run(par, 'sess-p', { agent_id: 'a123', agent_type: 'Explore' })
  const parLatchAfter = fs.readFileSync(parLatchFile, 'utf8'), parWarnedAfterSeat = warnedLines(par).length
  const seatFresh = fixture('seat-fresh')
  write(seatFresh.transcript, lines(entry(150000)))
  const s2 = run(seatFresh, 'sess-seat', { agent_id: 'a124', agent_type: 'Explore' })
  const admitted = run(par, 'sess-p')
  assert.equal(p1.out, '')
  assert.equal(JSON.parse(latchBefore).warned, false)
  assert.equal(s1.code, 0, s1.err)
  assert.equal(s1.out, '')
  assert.equal(s2.out, '')
  assert.equal(parLatchAfter, latchBefore)
  assert.equal(parWarnedAfterSeat, 0)
  assert.ok(!fs.existsSync(latchFile('sess-seat')))
  assert.equal(warnedLines(seatFresh).length, 0)
  assert.match(s1.err, /gauge skipped — \S/)
  assert.ok(isWarning(admitted), admitted.out)
  assert.equal(warnedLines(par).length, 1)
})

// The same record and the same transcript path as sess-1, whose warned line the record already carries: a new
// session id starts its own latch and warns in its own right, and the record then holds one line per session.
test('2e: main, already carrying sess-1\'s warned line, read by sess-2 at 10000 then 125000: sess-2 warns once, the record holds the sess-1 and sess-2 lines, the sess-2 latch warned', () => {
  need('2c')
  bridge('sess-2')
  write(main.transcript, lines(entry(10000)))
  run(main, 'sess-2')
  fs.appendFileSync(main.transcript, lines(user(), entry(125000)))
  const n2 = run(main, 'sess-2')
  assert.ok(isWarning(n2), `${n2.out} ${n2.err}`)
  assert.equal(JSON.stringify(warnedLines(main)), JSON.stringify(['- auto-cycle: warned sess-1 120000', '- auto-cycle: warned sess-2 120000']))
  assert.equal(latchOf('sess-2')?.warned, true)
})

// auto-cycle off, and the other stand-downs.
const off = fixture('off', { cycle: ['- auto-cycle: on cap 10 tier 1000', '- auto-cycle: off'] })
const none = fixture('none', { cycle: [] })
const exited = fixture('exited', { state: 'Exited.' })
const noMem = fixture('no-mem', { memory: false })
// [old clause, case, fixture, the exact reason the gauge prints on stderr]: the reasons the hook (auto-cycle off or not
// switched on) and followKickoff in dctr-kickoff.mjs (the record's state line, the memory file) give.
const STAND_DOWNS = [
  ['2f', 'auto-cycle off after an on line', off, `auto-cycle is off in ${off.recordAbs}`],
  ['2g', 'no auto-cycle line', none, `auto-cycle is not switched on in ${none.recordAbs}`],
  ['2h', 'an Exited record', exited, `the record ${exited.recordAbs} last state line reads "Exited.", not Open or Blocked`],
  ['2i', 'no memory file', noMem, `could not read the memory file ${path.join(noMem.proj, 'SESSION_MEMORY.md')} (ENOENT)`],
]
test('2f, 2g, 2h, 2i: auto-cycle off after an on line, no auto-cycle line, an Exited record and no memory file, three batches at 190000 each: exit 0, nothing on stdout, stderr the one line dctr: gauge skipped — and its reason (auto-cycle is off in <record>, auto-cycle is not switched on in <record>, the record\'s last state line reads "Exited.", not Open or Blocked, could not read the memory file (ENOENT)), no warned line, no latch', () => {
  for (const [, , f] of rows(STAND_DOWNS)) { write(f.transcript, lines(entry(190000))); bridge(`sd-${path.basename(f.proj)}`) }
  for (const [n, what, f, why] of rows(STAND_DOWNS)) {
    const sid = `sd-${path.basename(f.proj)}`
    const rs = [run(f, sid), run(f, sid), run(f, sid)]
    for (const r of rs) {
      assert.equal(r.code, 0, `${n} ${what}: ${r.err}`)
      assert.equal(r.out, '', `${n} ${what}`)
      assert.match(r.err, /gauge skipped — \S/, `${n} ${what}`)
      assert.equal(r.err, `dctr: gauge skipped — ${why}\n`, `${n} ${what}`)
    }
    assert.equal(warnedLines(f).length, 0, `${n} ${what}`)
    assert.equal(latchOf(sid), null, `${n} ${what}`)
    assert.ok(!fs.existsSync(latchFile(sid)), `${n} ${what}`)
  }
})

// U4: the stop file stops the gauge, in the session's repo or in the record's repo (Q1). The same fixture with the
// stop file gone warns, so the stand-down is the stop file's doing.
const stopS = fixture('stop-session'), stopR = fixture('stop-record')
test('2i2: stop-session (the stop file in the session\'s repo) and stop-record (in the record\'s repo) at 130000 past the tier: each stands down naming the stop file with no warned line; stop-session with the file removed warns', () => {
  fs.mkdirSync(path.join(stopR.proj, '.doctrine/.git'), { recursive: true })
  write(path.join(stopS.proj, '.doctrine/auto-cycle.stop'), '')
  write(path.join(stopR.proj, '.doctrine/records/.doctrine/auto-cycle.stop'), '')
  fs.mkdirSync(path.join(stopR.proj, '.doctrine/records/.git'), { recursive: true })
  // Each session already has a first reading of 10000 in its latch, so a 130000 reading is past the tier and its floor.
  for (const f of [stopS, stopR]) {
    const sid = `st-${path.basename(f.proj)}`
    write(f.transcript, lines(entry(130000))); bridge(sid)
    write(path.join(stateDir(sid), 'gauge.json'), JSON.stringify({ session_id: sid, firstUsed: 10000, lastUuid: null, unknownRun: 0, warned: false, warnedTier: null }))
  }
  const stopRuns = [stopS, stopR].map((f) => run(f, `st-${path.basename(f.proj)}`))
  const stopSWarnedWhileStopped = warnedLines(stopS)
  fs.rmSync(path.join(stopS.proj, '.doctrine/auto-cycle.stop'))
  const unstopped = run(stopS, 'st-stop-session')
  for (const r of stopRuns) {
    assert.equal(r.code, 0, r.err)
    assert.equal(r.out, '')
    assert.match(r.err, /gauge skipped — auto-cycle is stopped by the stop file/)
  }
  assert.deepEqual(stopSWarnedWhileStopped, [])
  assert.equal(warnedLines(stopR).length, 0)
  assert.ok(isWarning(unstopped), `${unstopped.out} ${unstopped.err}`)
  assert.equal(warnedLines(stopS).length, 1)
})

// E8-D10: three unknown readings in a row, end to end.
const unk = fixture('unknown')
test('2j: unknown, no transcript, three batches: the first states an unknown fact with no warning and no 0 tokens, the second gives no warning, the third is the warning naming the 200000 window in context and systemMessage, its output whole (gaugeContext for used null, window 200000, tier 120000, tierText unknown, the fact reading 3 in a row; systemMessage auto-cycle warning at unknown tokens of a 200000-token window, tier unknown, with that fact), and the line - auto-cycle: warned sess-u unknown', () => {
  bridge('sess-u')
  const k = [run(unk, 'sess-u'), run(unk, 'sess-u'), run(unk, 'sess-u')]
  assert.ok(!isWarning(k[0]), k[0].out)
  assert.match(k[0].ctx, /unknown/)
  assert.ok(!isWarning(k[1]), k[1].out)
  assert.ok(isWarning(k[2]), k[2].out)
  assert.equal(warnedLines(unk).length, 1)
  assert.equal(warnedLines(unk)[0], '- auto-cycle: warned sess-u unknown')
  assert.doesNotMatch(k[0].ctx, /\b0 tokens\b/)
  assert.ok(k[2].ctx.includes(String(W)))
  assert.ok(k[2].j?.systemMessage?.includes(String(W)), k[2].out)
  const fact3 = 'the context reading is unknown (missing), reading 3 in a row'
  assert.deepEqual(k[2].j, {
    hookSpecificOutput: { hookEventName: 'PostToolBatch', additionalContext: gaugeContext({ warn: true, used: null, window: W, tier: 120000, tierText: 'unknown', facts: [fact3] }) },
    systemMessage: `dctr gauge: auto-cycle warning at unknown tokens of a 200000-token window, tier unknown; ${fact3}`,
  })
})

// The latch's lastUuid is what makes a batch over an unchanged transcript stale (SC2).
test('2j2: stale, two batches over an unchanged transcript reading 10000: the first prints nothing; the second prints a PostToolBatch object whose additionalContext is gaugeContext with no warning and the one fact the context reading is unknown (stale), reading 1 in a row, and whose systemMessage is dctr gauge: and that fact; no warned line', () => {
  const st = fixture('stale')
  bridge('sess-st'); write(st.transcript, lines(user(), entry(10000)))
  const sa = run(st, 'sess-st'), sb = run(st, 'sess-st')
  const fact = 'the context reading is unknown (stale), reading 1 in a row'
  assert.equal(sa.code, 0, sa.err)
  assert.equal(sa.out, '')
  assert.equal(sb.code, 0, sb.err)
  assert.ok(!isWarning(sb), sb.out)
  assert.deepEqual(sb.j, {
    hookSpecificOutput: { hookEventName: 'PostToolBatch', additionalContext: gaugeContext({ warn: false, used: null, window: W, tier: 120000, tierText: '120000', facts: [fact] }) },
    systemMessage: `dctr gauge: ${fact}`,
  })
  assert.equal(warnedLines(st).length, 0)
})

// A latch left in the state dir under another session id is nobody's (ownLatch): neither its first reading nor its
// lastUuid may reach this session's batch.
const foreign = fixture('foreign-latch')
const foreignLatch = { session_id: 'sess-someone-else', firstUsed: 100000, lastUuid: 'fl-last', unknownRun: 0, warned: true, warnedTier: '120000', warnedAt: 1 }
test('3k: without the gauge, the planted gauge.json for sess-fl names sess-someone-else, warned, first reading 100000 (floor 165000, above the 130000 crossing) and lastUuid fl-last, the uuid of the foreign-latch transcript\'s last entry', () => {
  bridge('sess-fl'); write(foreign.transcript, lines(user(), entry(10000, { uuid: 'fl-last' })))
  write(path.join(stateDir('sess-fl'), 'gauge.json'), JSON.stringify(foreignLatch))
  done.add('3k')
  const planted = JSON.parse(fs.readFileSync(path.join(stateDir('sess-fl'), 'gauge.json'), 'utf8'))
  assert.deepEqual(planted, foreignLatch)
  assert.notEqual(planted.session_id, 'sess-fl')
  assert.ok(planted.firstUsed + HANDOFF_COST_TOKENS > 130000)
  assert.equal(parsed(fs.readFileSync(foreign.transcript, 'utf8')).at(-1).uuid, planted.lastUuid)
})

test('2t: foreign-latch, another session\'s warned latch in sess-fl\'s state dir: the 10000 batch prints nothing and writes sess-fl\'s own latch (first reading 10000, lastUuid fl-last, not warned); the 130000 batch then warns with the line - auto-cycle: warned sess-fl 120000', () => {
  need('3k')
  const fa = run(foreign, 'sess-fl')
  const la = latchOf('sess-fl')
  fs.appendFileSync(foreign.transcript, lines(user(), entry(130000, { uuid: 'fl-cross' })))
  const fb = run(foreign, 'sess-fl')
  assert.equal(fa.code, 0, fa.err)
  assert.equal(fa.out, '')
  assert.deepEqual(la, { session_id: 'sess-fl', firstUsed: 10000, lastUuid: 'fl-last', unknownRun: 0, warned: false, warnedTier: null })
  assert.ok(isWarning(fb), `${fb.out} ${fb.err}`)
  assert.deepEqual(warnedLines(foreign), ['- auto-cycle: warned sess-fl 120000'])
  assert.equal(latchOf('sess-fl')?.session_id, 'sess-fl')
  assert.equal(latchOf('sess-fl')?.warned, true)
})

// E8-D11: every error fact on every batch, and the floor.
const mal = fixture('malformed', { cycle: ['- auto-cycle: on cap 10 tier 12k'] })
test('2k: malformed, tier 12k, readings 10000 then 190000: malformed tier "12k" on both batches, no warning and no warned line', () => {
  bridge('sess-m'); write(mal.transcript, lines(entry(10000)))
  const ma = run(mal, 'sess-m')
  fs.appendFileSync(mal.transcript, lines(entry(190000)))
  const mb = run(mal, 'sess-m')
  assert.ok(ma.ctx.includes('malformed tier "12k"'), ma.out)
  assert.ok(mb.ctx.includes('malformed tier "12k"'), mb.out)
  assert.ok(!isWarning(ma), ma.out)
  assert.ok(!isWarning(mb))
  assert.equal(warnedLines(mal).length, 0)
})

const hi = fixture('high', { cycle: ['- auto-cycle: on cap 10 tier 95%'] })
test('2l: high, tier 95% of a 200000 window, two batches: the above-90% configuration error on both', () => {
  bridge('sess-h'); write(hi.transcript, lines(entry(10000)))
  const ha = run(hi, 'sess-h'), hb = run(hi, 'sess-h')
  assert.ok(ha.ctx.includes(CFG), ha.out)
  assert.ok(hb.ctx.includes(CFG), hb.out)
})

const low = fixture('low', { cycle: ['- auto-cycle: on cap 10 tier 1000'] })
const floor = 10000 + HANDOFF_COST_TOKENS
test('2m: low, tier 1000 under the floor 75000 (first reading 10000): the floor error named, no warning at 10000 or 74999, the warning at 75001 naming the floor, and the line - auto-cycle: warned sess-l 75000', () => {
  bridge('sess-l'); write(low.transcript, lines(entry(10000)))
  const la = run(low, 'sess-l')
  fs.appendFileSync(low.transcript, lines(entry(floor - 1)))
  const lb = run(low, 'sess-l')
  fs.appendFileSync(low.transcript, lines(entry(floor + 1)))
  const lc = run(low, 'sess-l')
  done.add('2m')
  assert.ok(la.ctx.includes(`tier 1000 below the floor ${floor}, raised to the floor`), la.out)
  assert.ok(!isWarning(la))
  assert.ok(!isWarning(lb), lb.out)
  assert.ok(isWarning(lc), lc.out)
  assert.ok(lc.ctx.includes(`tier 1000 below the floor ${floor}`))
  assert.equal(warnedLines(low)[0], `- auto-cycle: warned sess-l ${floor}`)
})

const lowEq = fixture('low-eq', { cycle: ['- auto-cycle: on cap 10 tier 1000'] })
test('2m2: low-eq, tier 1000 under the floor 75000: no warning at 10000 or 74999, the warning at exactly 75000 naming 75000 tokens, and the line - auto-cycle: warned sess-le 75000', () => {
  bridge('sess-le'); write(lowEq.transcript, lines(entry(10000)))
  const lea = run(lowEq, 'sess-le')
  fs.appendFileSync(lowEq.transcript, lines(entry(floor - 1)))
  const leb = run(lowEq, 'sess-le')
  fs.appendFileSync(lowEq.transcript, lines(entry(floor)))
  const lec = run(lowEq, 'sess-le')
  done.add('2m2')
  assert.ok(!isWarning(lea), lea.out)
  assert.ok(!isWarning(leb), leb.out)
  assert.ok(isWarning(lec), lec.out)
  assert.ok(lec.ctx.includes(`${floor} tokens`))
  assert.equal(warnedLines(lowEq)[0], `- auto-cycle: warned sess-le ${floor}`)
})

test('2n: no bridge file: window unknown on both batches of no-bridge (tier 120000), which warns at 130000, and on pct-no-bridge (tier 60%), which does not warn at 190000', () => {
  const nob = fixture('no-bridge', { cycle: ['- auto-cycle: on cap 10 tier 120000'] })
  write(nob.transcript, lines(entry(10000)))
  const na = run(nob, 'sess-nb')
  fs.appendFileSync(nob.transcript, lines(entry(130000)))
  const nb2 = run(nob, 'sess-nb')
  const pct = fixture('pct-no-bridge', { cycle: ['- auto-cycle: on cap 10 tier 60%'] })
  write(pct.transcript, lines(entry(190000)))
  const pa = run(pct, 'sess-pnb')
  assert.ok(na.ctx.includes('window unknown'), na.out)
  assert.ok(nb2.ctx.includes('window unknown'), nb2.out)
  assert.ok(isWarning(nb2))
  assert.ok(pa.ctx.includes('window unknown'), pa.out)
  assert.ok(!isWarning(pa))
})

test('2o: other-bridge, a bridge file for sess-o whose session_id is sess-someone-else: window unknown', () => {
  const oth = fixture('other-bridge', { cycle: ['- auto-cycle: on cap 10 tier 60%'] })
  bridge('sess-o', W, 'sess-someone-else'); write(oth.transcript, lines(entry(10000)))
  const oa = run(oth, 'sess-o')
  done.add('2o')
  assert.ok(oa.ctx.includes('window unknown'), oa.out)
})

// SC9: a record the gauge cannot append to is a fact, and the warning still goes out.
test('2q: record-ro, the record made read-only before a 130000 crossing: the warning still goes out with a fact naming the EACCES append failure, and no warned line', () => {
  const ro = fixture('record-ro')
  bridge('sess-ro'); write(ro.transcript, lines(entry(10000)))
  run(ro, 'sess-ro')
  fs.appendFileSync(ro.transcript, lines(user(), entry(130000)))
  fs.chmodSync(ro.recordAbs, 0o444)
  let roBlocked = false
  try { fs.accessSync(ro.recordAbs, fs.constants.W_OK) } catch (e) { if (e.code !== 'EACCES' && e.code !== 'EPERM') throw e; roBlocked = true }
  const rob = run(ro, 'sess-ro')
  fs.chmodSync(ro.recordAbs, 0o644)
  assert.ok(roBlocked, 'the read-only record is still writable here (running as root?)')
  assert.ok(isWarning(rob), `${rob.out} ${rob.err}`)
  assert.match(rob.ctx, /warned line could not be appended to .+ \(EACCES\)/)
  assert.equal(warnedLines(ro).length, 0)
})

// E8-D4: the record's own warned line for this session holds when the latch write failed.
test('2r: latch-ro, the state dir made read-only: the 130000 crossing warns with a latch-not-written fact and the latch unwarned, and the 140000 batch after it reads the record\'s warned line, so no second warning and one line', () => {
  const lro = fixture('latch-ro')
  bridge('sess-lro'); write(lro.transcript, lines(entry(10000)))
  run(lro, 'sess-lro')
  fs.chmodSync(stateDir('sess-lro'), 0o555)
  let lroBlocked = false
  let lrb, lroLatch, lrc
  try {
    try { fs.writeFileSync(path.join(stateDir('sess-lro'), 'probe'), 'x') } catch (e) { if (e.code !== 'EACCES' && e.code !== 'EPERM') throw e; lroBlocked = true }
    fs.appendFileSync(lro.transcript, lines(user(), entry(130000)))
    lrb = run(lro, 'sess-lro')
    lroLatch = latchOf('sess-lro')
    fs.appendFileSync(lro.transcript, lines(user(), entry(140000)))
    lrc = run(lro, 'sess-lro')
  } finally { fs.chmodSync(stateDir('sess-lro'), 0o755) }
  assert.ok(lroBlocked, 'the read-only state dir is still writable here (running as root?)')
  assert.ok(isWarning(lrb), `${lrb.out} ${lrb.err}`)
  assert.match(lrb.ctx, /latch .+ could not be written/)
  assert.equal(lroLatch?.warned, false)
  assert.ok(!isWarning(lrc), lrc.out)
  assert.equal(warnedLines(lro).length, 1)
})

// E8-D10: one tool-result entry larger than the first read chunk after the last usage entry.
const big = fixture('big-tail')
test('2s: big-tail, a 600 KB tool result after the 130000 entry before-big: the entry is read, the crossing warns naming 130000, the latch\'s lastUuid is before-big', () => {
  bridge('sess-big'); write(big.transcript, lines(entry(10000)))
  run(big, 'sess-big')
  const BIG_RESULT = JSON.stringify({ type: 'user', uuid: 'big', isSidechain: false, message: { role: 'user', content: [{ type: 'tool_result', content: 'x'.repeat(600 * 1024) }] } })
  fs.appendFileSync(big.transcript, lines(user(), entry(130000, { uuid: 'before-big' }), BIG_RESULT))
  const bgb = run(big, 'sess-big')
  done.add('2s')
  assert.ok(isWarning(bgb), `${bgb.out.slice(0, 400)} ${bgb.err}`)
  assert.ok(bgb.ctx.includes('130000'))
  assert.equal(latchOf('sess-big')?.lastUuid, 'before-big')
})

const huge = fixture('huge-tail', { cycle: ['- auto-cycle: on cap 10 tier 120000'] })
test('2s2: huge-tail, a 2200 KB tool result after the 130000 entry before-huge: the whole file is read, the crossing warns naming 130000, the latch\'s lastUuid is before-huge', () => {
  bridge('sess-huge'); write(huge.transcript, lines(entry(10000)))
  run(huge, 'sess-huge')
  const HUGE_RESULT = JSON.stringify({ type: 'user', uuid: 'huge', isSidechain: false, message: { role: 'user', content: [{ type: 'tool_result', content: 'y'.repeat(2200 * 1024) }] } })
  fs.appendFileSync(huge.transcript, lines(user(), entry(130000, { uuid: 'before-huge' }), HUGE_RESULT))
  const hgb = run(huge, 'sess-huge')
  done.add('2s2')
  assert.ok(isWarning(hgb), `${hgb.out.slice(0, 400)} ${hgb.err}`)
  assert.ok(hgb.ctx.includes('130000'))
  assert.equal(latchOf('sess-huge')?.lastUuid, 'before-huge')
})

// ---------------------------------------------------------------- Codex: the gauge on PostToolUse (E8-D4, D10, D11, D21, D23)

// The environment dctr-codex.hooks.selftest.mjs gives its hooks: a herdr TUI pane, and a CLAUDE_PROJECT_DIR naming
// another directory, since a Codex session inherits whatever launched it and must read its own cwd. herdr here is the
// tripwire, which the gauge never execs.
const decoy = path.join(tmp, 'decoy'); fs.mkdirSync(decoy)
const cEnv = {
  ...env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
  HERDR_PANE_ID: 'wX:p1', HERDR_ENV: '1', TERM_PROGRAM: 'herdr', CLAUDE_PROJECT_DIR: decoy, CLAUDE_CONFIG_DIR: path.join(tmp, 'config'),
}
for (const k of ['HERDR_WORKSPACE_ID', 'DCTR_VIEW_REQUEST_DIR', 'DCTR_TYPER_SCRIPT', 'DCTR_WATCH_SCRIPT', 'DCTR_CYCLE_SCRIPT', 'CLAUDE_CODE_SESSION_ID', 'CODEX_SESSION_ID', 'HC_TERMINAL_ID']) delete cEnv[k]
// The Codex suite's stub: a script that appends what it is handed to STUB_LOG, standing in for the typer.
const stub = path.join(tmp, 'stub.mjs')
fs.writeFileSync(stub, `import fs from 'node:fs'\nfs.appendFileSync(process.env.STUB_LOG, (process.argv[2] ?? fs.readFileSync(0, 'utf8')) + '\\n')\n`)
/** A project whose memory file names a handoff naming the record, as the Codex suite builds it; `lines` follow the on
 *  line. A `.git` directory marks the project as its repo (the suite's `git init`; the gauge reads only its presence). */
function project(name, { on = '- auto-cycle: on cap 10 tier 10000', lines = [], state = 'Open' } = {}) {
  const dir = path.join(tmp, 'fx', name), proj = path.join(dir, 'proj')
  fs.mkdirSync(path.join(proj, '.git'), { recursive: true })
  const record = path.join(proj, '.doctrine/records/r.md')
  write(record, ['# e10-fixture record', 'Wrapper: doctrine-code', '', `- State: ${state}`, ...(on ? [on] : []), ...lines, ''].join('\n'))
  write(path.join(proj, 'SESSION_MEMORY.md'), '# Session memory\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md | state: open\n')
  write(path.join(proj, 'docs/handoffs/h.md'), 'supersedes: none\nphase: `e10-fixture`, state: Open\nrecord: `.doctrine/records/r.md`\nwrapper: doctrine-code\n\n# Handoff\n')
  return { name, dir, proj, record }
}
const rollout = (f, id, ls) => { const p = path.join(f.dir, 'sessions', `rollout-2026-09-28T18-52-46-${id}.jsonl`); write(p, ls.length ? lines(ls) : ''); return p }
const as = (base, f, id, transcript, more = {}) => ({ ...base, session_id: id, transcript_path: transcript, cwd: f.proj, ...more })
const gauge = (payload, extra = {}) => fire(payload, { ...cEnv, ...extra })
const recLines = (f, re) => fs.readFileSync(f.record, 'utf8').split('\n').filter((l) => re.test(l))

// The tier sits above the floor (the first reading 17503 plus 65000), so a crossing needs a later, larger reading:
// TUI_NEXT's token_count with its input raised (derived fixture, the only field changed), and a third one larger still.
const gg = project('gauge', { on: '- auto-cycle: on cap 10 tier 90000' })
const up95 = F.TUI_NEXT.map((l) => l.replace('"last_token_usage":{"input_tokens":17501', '"last_token_usage":{"input_tokens":95000'))
const up99 = F.TUI_NEXT.map((l) => l.replace('"last_token_usage":{"input_tokens":17501', '"last_token_usage":{"input_tokens":99000').replace('2026-09-28T18:53:17.141Z', '2026-09-28T18:53:59.000Z'))
const gT = rollout(gg, 'g1', F.TUI_TURN)
const post = (id, t = gT, more = {}) => gauge(as(F.POST_MAIN, gg, id, t, more))
const warned = () => recLines(gg, /^- auto-cycle: warned /)
let g2, g3

test('codex 1b: gauge, tier 90000, on TUI_TURN (17503) then up95: silent below the tier; the next PostToolUse warns as PostToolUse additionalContext with 95000 tokens of a 258400-token window; after up99 the record\'s warned lines are the one line - auto-cycle: warned g1 90000; the latch after up95 holds first reading 17503 and lastUuid 2026-09-28T18:53:17.141Z, up95\'s token_count', () => {
  const g0 = post('g1')
  fs.appendFileSync(gT, lines(up95))
  const g1 = post('g1'), l1c = latchOf('g1')
  g2 = post('g1')
  fs.appendFileSync(gT, lines(up99))
  g3 = post('g1')
  done.add('codex 1b')
  assert.equal(g0.code, 0, g0.err)
  assert.equal(g0.out, '')
  assert.equal(g1.code, 0, g1.err)
  assert.equal(g1.j?.hookSpecificOutput?.hookEventName, 'PostToolUse', g1.out)
  assert.ok(g1.j.hookSpecificOutput.additionalContext.includes('95000 tokens of a 258400-token context window'), g1.out)
  assert.equal(JSON.stringify(warned()), '["- auto-cycle: warned g1 90000"]')
  assert.equal(l1c?.lastUuid, '2026-09-28T18:53:17.141Z')
  assert.equal(l1c?.firstUsed, 17503)
})

test('codex 1b2: gauge, a second PostToolUse after the same token_count exits 0 with nothing on stdout and stderr the one line dctr: gauge skipped — the batch of this token_count was already read; up99 in session g1 exits 0 with no warning, one warned line, and the latch\'s lastUuid 2026-09-28T18:53:59.000Z, up99\'s token_count', () => {
  need('codex 1b')
  assert.equal(g2.code, 0, g2.err)
  assert.equal(g2.out, '')
  assert.equal(g2.err, 'dctr: gauge skipped — the batch of this token_count was already read\n')
  assert.equal(g3.code, 0, g3.err)
  assert.ok(!g3.out.includes('auto-cycle: ready'), g3.out)
  assert.equal(warned().length, 1)
  assert.equal(latchOf('g1')?.lastUuid, '2026-09-28T18:53:59.000Z')
})

test('codex 1b3: gauge, session g2 on TUI_TURN then up95 warns once more, with its own line - auto-cycle: warned g2 90000', () => {
  need('codex 1b')
  const g2T = rollout(gg, 'g2', F.TUI_TURN)
  post('g2', g2T)
  fs.appendFileSync(g2T, lines(up95))
  const g4 = post('g2', g2T)
  done.add('codex 1b3')
  assert.ok(g4.j?.hookSpecificOutput?.additionalContext.includes('auto-cycle: ready'), g4.out)
  assert.equal(warned().length, 2)
  assert.equal(warned()[1], '- auto-cycle: warned g2 90000')
})

test('codex 1b4: gauge, a seat PostToolUse (POST_MAIN with agent_id a1, and the captured POST_SEAT) prints nothing, writes no latch for g3 and no third warned line', () => {
  need('codex 1b3')
  const gs = post('g3', gT, { agent_id: 'a1', agent_type: 'worker' })
  const gSeat = gauge(as(F.POST_SEAT, gg, 'g3', gT))
  assert.equal(gs.out, '')
  assert.equal(gSeat.out, '')
  assert.equal(latchOf('g3'), null)
  assert.ok(!fs.existsSync(latchFile('g3')))
  assert.equal(warned().length, 2)
})

test('codex 1b5: gauge, a PostToolUse on RUN3 cut before its first token_count: exit 0, silent, no latch for g4', () => {
  const gFirst = rollout(gg, 'g4', F.RUN3.slice(0, F.RUN3.findIndex((l) => l.includes('POST-MARKER'))))
  const g5 = post('g4', gFirst)
  assert.equal(g5.code, 0, g5.err)
  assert.equal(g5.out, '')
  assert.equal(latchOf('g4'), null)
  assert.ok(!fs.existsSync(latchFile('g4')))
})

test('codex 1b6: gauge-pct, tier 5% of the rollout\'s 258400 window, is 12920 raised to the floor 82503 with no warning; gauge-nowin, a rollout with no window, reports window unknown', () => {
  const pctG = project('gauge-pct', { on: '- auto-cycle: on cap 10 tier 5%' })
  const pctT = rollout(pctG, 'p1', F.TUI_TURN)
  const p1 = gauge(as(F.POST_MAIN, pctG, 'p1', pctT))
  const nwG = project('gauge-nowin', { on: '- auto-cycle: on cap 10 tier 60%' })
  const nwT = rollout(nwG, 'n1', F.TUI_TURN.map((l) => l.replace(/,"model_context_window":258400/, '')))
  const n1 = gauge(as(F.POST_MAIN, nwG, 'n1', nwT))
  assert.ok(p1.j?.hookSpecificOutput?.additionalContext.includes('tier 12920 below the floor 82503, raised to the floor'), p1.out)
  assert.ok(!p1.j.hookSpecificOutput.additionalContext.includes('auto-cycle: ready'))
  assert.ok(n1.j?.hookSpecificOutput?.additionalContext.includes('window unknown'), n1.out)
})

test('codex 1b7: gauge-unknown, a rollout whose only token_count is cut mid-line, three PostToolUse: unknown (unparseable) reading 1, no warning on the second, the third warns as three unknown readings with - auto-cycle: warned u1 unknown', () => {
  const unG = project('gauge-unknown', { on: '- auto-cycle: on cap 10 tier 90000' })
  const unT = rollout(unG, 'u1', [F.TUI_TURN.slice(0, 10), F.TUI_TURN[10].slice(0, 90)])
  const u = [1, 2, 3].map(() => gauge(as(F.POST_MAIN, unG, 'u1', unT)))
  assert.ok(u[0].j?.hookSpecificOutput?.additionalContext.includes('unknown (unparseable), reading 1 in a row'), u[0].out)
  assert.ok(!u[1].out.includes('auto-cycle: ready'), u[1].out)
  assert.ok(u[2].j?.hookSpecificOutput?.additionalContext.includes('three context readings in a row were unknown'), u[2].out)
  assert.equal(JSON.stringify(recLines(unG, /warned/)), '["- auto-cycle: warned u1 unknown"]')
})

// E8-D23's session-isolation half: a newer rollout of another session in the same directory, reading far higher.
let isoG
test('codex 1b8: gauge-iso, tier 100000, beside another session\'s newer rollout at 230000: exit 0, silent, latch first reading 17503 (its own rollout\'s), no warned line', () => {
  isoG = project('gauge-iso', { on: '- auto-cycle: on cap 10 tier 100000' })
  const isoT = rollout(isoG, 'i1', F.TUI_TURN)
  write(path.join(isoG.dir, 'sessions', 'rollout-2026-09-28T19-00-00-other.jsonl'), lines(F.TUI_TURN.map((l) => l.replace('"input_tokens":17503', '"input_tokens":230000'))))
  const iso = gauge(as(F.POST_MAIN, isoG, 'i1', isoT))
  done.add('codex 1b8')
  assert.equal(iso.code, 0, iso.err)
  assert.equal(iso.out, '')
  assert.equal(latchOf('i1')?.firstUsed, 17503)
  assert.equal(recLines(isoG, /warned/).length, 0)
})

// Derived: past the last token_count, one tool output line of 700 KB, longer than the gauge's first tail read.
test('codex 1b10: gauge-big, a 700 KB tool output after the last token_count: the reading 17503 is still found, silent, latch first reading 17503', () => {
  const bigG = project('gauge-big', { on: '- auto-cycle: on cap 10 tier 100000' })
  const bigLine = F.TUI_TURN[9].replace(/"output":\[.*\],"internal_chat/, `"output":${JSON.stringify('x'.repeat(700 * 1024))},"internal_chat`)
  const bigT = rollout(bigG, 'big1', [F.TUI_TURN, bigLine])
  const bg = gauge(as(F.POST_MAIN, bigG, 'big1', bigT))
  assert.equal(bg.code, 0, bg.err)
  assert.equal(bg.out, '')
  assert.equal(latchOf('big1')?.firstUsed, 17503, `${bg.err} ${JSON.stringify(latchOf('big1'))}`)
  assert.ok(fs.statSync(bigT).size > 700 * 1024)
  assert.ok(bigLine.length > 700 * 1024)
})

test('codex 1b9: gauge-off, auto-cycle off: nothing on stdout and no latch for o1', () => {
  const offG = project('gauge-off', { on: '- auto-cycle: off' })
  const o = gauge(as(F.POST_MAIN, offG, 'o1', rollout(offG, 'o1', F.TUI_TURN)))
  assert.equal(o.out, '')
  assert.equal(latchOf('o1'), null)
  assert.ok(!fs.existsSync(latchFile('o1')))
})

test('codex 2b: quiet-gauge, tier 100000, on TUI_TURN: silent, a latch with first reading 17503, no warned line', () => {
  const qg = project('quiet-gauge', { on: '- auto-cycle: on cap 10 tier 100000' })
  const qg1 = gauge(as(F.POST_MAIN, qg, 'm2', rollout(qg, 'm2', F.TUI_TURN)))
  assert.equal(qg1.out, '')
  assert.equal(latchOf('m2')?.firstUsed, 17503)
  assert.equal(recLines(qg, /warned/).length, 0)
})

// N1: a Codex process started from a Claude Code shell inherits CLAUDE_CODE_SESSION_ID, and its gauge stands down. u2's
// first reading, 99000, floors the tier at 164000, so without the stand-down it would print the floor fact and write a latch.
test('codex 1f: under-claude, CLAUDE_CODE_SESSION_ID set and DCTR_TYPER_SCRIPT a stub, a PostToolUse for u2 on TUI_TURN plus up99: exit 0, nothing on stdout, the record unchanged, no typer log, no latch for u2, no herdr call', () => {
  const uc = project('under-claude', { on: '- auto-cycle: on cap 10 tier 90000', lines: ['- auto-cycle: warned u1 10000'] })
  write(latchFile('u1'), JSON.stringify({ session_id: 'u1', warned: true, warnedAt: Date.now() - 60000 }))
  const typerLog = path.join(uc.dir, 'typer.log')
  const ucEnv = { CLAUDE_CODE_SESSION_ID: 'c1a0de00-0000-4000-8000-00000000000c', DCTR_TYPER_SCRIPT: stub, STUB_LOG: typerLog }
  const ucT = rollout(uc, 'u1', [F.TUI_TURN, up99])
  const ucBefore = fs.readFileSync(uc.record, 'utf8')
  const r = gauge(as(F.POST_MAIN, uc, 'u2', ucT), ucEnv)
  assert.equal(r.code, 0, r.err)
  assert.equal(r.out, '')
  assert.equal(fs.readFileSync(uc.record, 'utf8'), ucBefore)
  assert.ok(!fs.existsSync(typerLog))
  assert.equal(latchOf('u2'), null)
  assert.ok(!fs.existsSync(latchFile('u2')))
  assert.ok(!fs.existsSync(tripwire))
})

test('2p: the tripwire herdr on PATH never fired across every run above', () => {
  assert.ok(!fs.existsSync(tripwire), 'the gauge exec\'d herdr')
})

// ---------------------------------------------------------------- clause 3: the fixtures carry it

// Each line parsed, null for a line that is not JSON (a SyntaxError); any other error throws.
const parsed = (t) => t.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) } catch (e) { if (!(e instanceof SyntaxError)) throw e; return null } })
const tot = (e) => e.message.usage.input_tokens + e.message.usage.cache_creation_input_tokens + e.message.usage.cache_read_input_tokens
const lastOnOff = (f) => fs.readFileSync(f.recordAbs, 'utf8').split('\n').filter((l) => /^- auto-cycle: (on|off)\b/.test(l)).at(-1) || null
const ON_FIXTURES = [main, exited, unk, mal, hi, low]

test('3d: without the gauge, off ends on off after an on line, none has no on or off line, main, exited, unknown, malformed, high and low end on an on line, no-mem has no memory file, exited\'s record says Exited', () => {
  assert.equal(lastOnOff(off), '- auto-cycle: off')
  assert.match(fs.readFileSync(off.recordAbs, 'utf8'), /auto-cycle: on/)
  assert.equal(lastOnOff(none), null)
  for (const f of rows(ON_FIXTURES)) assert.match(lastOnOff(f), /^- auto-cycle: on /, f.proj)
  assert.ok(!fs.existsSync(path.join(noMem.proj, 'SESSION_MEMORY.md')))
  assert.match(fs.readFileSync(exited.recordAbs, 'utf8'), /State: Exited/)
})

test('3e: without the gauge, unknown has no transcript, sess-nb has no bridge file, and sess-o\'s bridge file names sess-someone-else', () => {
  need('2o')
  assert.ok(!fs.existsSync(unk.transcript))
  assert.ok(!fs.existsSync(bridgeFile('sess-nb')))
  assert.equal(JSON.parse(fs.readFileSync(bridgeFile('sess-o'), 'utf8')).session_id, 'sess-someone-else')
})

const onTier = (f) => /^- auto-cycle: on cap \d+ tier (\S+)$/m.exec(fs.readFileSync(f.recordAbs, 'utf8'))?.[1]
const usages = (f) => parsed(fs.readFileSync(f.transcript, 'utf8')).filter((e) => e?.type === 'assistant' && e.message?.usage).map(tot)
test('3f: without the gauge, low and low-eq carry tier 1000 under their floor 75000 (first reading 10000 plus 65000), low reads 10000, 74999, 75001 and low-eq 10000, 74999, 75000', () => {
  need('2m', '2m2')
  const [lu, eu] = [usages(low), usages(lowEq)]; const fl = lu[0] + HANDOFF_COST_TOKENS
  assert.equal(onTier(low), '1000')
  assert.equal(onTier(lowEq), '1000')
  assert.ok(Number(onTier(low)) < fl)
  assert.equal(fl, floor)
  assert.equal(eu[0], lu[0])
  assert.equal(JSON.stringify(lu), JSON.stringify([lu[0], fl - 1, fl + 1]))
  assert.equal(JSON.stringify(eu), JSON.stringify([eu[0], fl - 1, fl]))
})

const hasUsage = (x) => parsed(x).some((e) => e?.type === 'assistant' && e.message?.usage)
test('3h: without the gauge, big-tail\'s last 512 KB holds no assistant entry with usage and the whole file does', () => {
  need('2s')
  const buf = fs.readFileSync(big.transcript); const t = buf.subarray(buf.length - 512 * 1024).toString('utf8')
  assert.ok(!hasUsage(t.slice(t.indexOf('\n') + 1)))
  assert.ok(hasUsage(buf.toString('utf8')))
})

test('3h2: without the gauge, huge-tail\'s last 2 MB holds no assistant entry with usage and the whole file does', () => {
  need('2s2')
  const buf = fs.readFileSync(huge.transcript); const t = buf.subarray(buf.length - 2 * 1024 * 1024).toString('utf8')
  assert.ok(!hasUsage(t.slice(t.indexOf('\n') + 1)))
  assert.ok(hasUsage(buf.toString('utf8')))
})

test('3g: without the gauge, bridgeFile(sess-x) is the session\'s state dir plus bridge.json', () => {
  assert.equal(bridgeFile('sess-x'), path.join(stateDir('sess-x'), 'bridge.json'))
})

test('codex 3c, 3d: without the gauge, TUI_TURN carries input_tokens 17503 and its last token_count reads 17503, above the tier 10000 and below 100000; up95 and up99 each differ from TUI_NEXT in one line, carrying last_token_usage input_tokens 95000, and 99000 with the timestamp 2026-09-28T18:53:59.000Z; gauge-iso\'s other rollout carries input_tokens 230000', () => {
  need('codex 1b8')
  assert.ok(F.TUI_TURN.some((l) => l.includes('"input_tokens":17503')))
  const lastCount = F.TUI_TURN.map((l) => JSON.parse(l)).filter((e) => e.type === 'event_msg' && e.payload?.type === 'token_count').at(-1).payload.info.last_token_usage.input_tokens
  assert.equal(lastCount, 17503)
  assert.ok(10000 < lastCount)
  assert.ok(100000 > lastCount)
  assert.equal(up95.filter((l, i) => l !== F.TUI_NEXT[i]).length, 1)
  assert.ok(up95.some((l) => l.includes('"last_token_usage":{"input_tokens":95000')))
  assert.equal(up99.filter((l, i) => l !== F.TUI_NEXT[i]).length, 1)
  assert.ok(up99.some((l) => l.includes('"last_token_usage":{"input_tokens":99000') && l.includes('2026-09-28T18:53:59.000Z')))
  assert.ok(fs.readFileSync(path.join(isoG.dir, 'sessions', 'rollout-2026-09-28T19-00-00-other.jsonl'), 'utf8').includes('"input_tokens":230000'))
})

test('3w: without the gauge, the herdr found first on the children\'s PATH is the shim, and the shim\'s bytes copied into tmp/shim-$HOME (a literal $) and run with an empty env exit with status 0 and write herdr-was-called beside the copy', () => {
  assert.equal(sp('sh', ['-c', 'command -v herdr'], { env, encoding: 'utf8' }).stdout.trim(), herdrShim)
  const dir = path.join(tmp, 'shim-$HOME'), copy = path.join(dir, 'herdr')
  write(copy, fs.readFileSync(herdrShim, 'utf8')); fs.chmodSync(copy, 0o755)
  assert.equal(fs.readFileSync(copy, 'utf8'), SHIM)
  const r = sp(copy, [], { env: {}, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(fs.existsSync(path.join(dir, 'herdr-was-called')))
})
