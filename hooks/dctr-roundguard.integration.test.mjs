// node:test suite driving hooks/dctr-roundguard.mjs, the round guard (issue #62, visibility-62 seams S1 and S2), end to
// end: the clauses of hooks/dctr-roundguard.selftest.mjs, the selftest this pair replaces, that spawn a process, in
// that file's order. Each hook case spawns it with a payload on stdin, a tripwire `herdr` first on PATH, a scratch TMPDIR and HC_TERMINAL_ID
// removed from the environment; one of 2o's runs is under a preload (--import) that writes stdout as macOS writes to
// a pipe.
// Then, without the hook, it proves the disk fixtures those cases read, runs the BASH fixtures of
// hooks/dctr-roundguard.fixtures.mjs under real bash with a stub `node` first on PATH, and proves the preload. It
// makes one dir under the home dir, which 3h checks lies outside every tmp dir, and one under os.tmpdir(), each fixture going in the one its
// case needs, and removes both on exit; the fixture files and links outside any test are made when the file
// loads, the rest in the test whose case reads them. hooks/dctr-roundguard.test.mjs tests the decisions in process.
// 2p and 2q are new, the selftest having no case for either: the latch keys a refusal by its record, and a latch that
// parses to something other than an array allows the call. Each title starts with the old selftest's clause id (2p and
// 2q their own) and names the fixtures its test runs (the case each belongs to)
// and the answer it asserts for them, nothing beyond those inputs. Every module-scope table, emptied, trips a test, apart
// from D, and R in hooks/dctr-roundguard.fixtures.mjs, whose emptying fails the file as it loads (D's record paths
// and R's record texts are written at load).
// Needs bash.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a case means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { LINE, TOKEN, REC, RT, F, R, G, H, longRoot, isRound, unproved, BASH } from './dctr-roundguard.fixtures.mjs'

// A table's rows, failing when the table is emptied.
const list = (t) => { assert.ok(t.length > 0, 'the fixture table is empty'); return t }
const rows = (t) => list(Object.entries(t))

// ---------------------------------------------------------------- clause 2: the hook end to end

const hook = path.join(import.meta.dirname, 'dctr-roundguard.mjs')
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-roundguard-')))   // macOS: os.tmpdir() is under the /var link
// Both dirs are removed on the process's exit, not in after(), which node:test never runs when the file throws as it
// loads (an emptied D or R, a write or link the volume refuses).
let durable
process.on('exit', () => { for (const d of [tmp, durable]) if (d) fs.rmSync(d, { recursive: true, force: true }) })
durable = fs.mkdtempSync(path.join(os.homedir(), '.dctr-roundguard-'))   // a record dir outside every tmp dir
// The fixture commands write these paths unquoted into bash, and the stub dirs go first on PATH: a dir whose path holds
// any character but letters, digits, '.', '_', '/' and '-' is refused rather than split, expanded or run as shell.
for (const d of [tmp, durable]) if (!/^[A-Za-z0-9._\/-]+$/.test(d)) throw new Error(`the dir ${d} holds a character outside A-Z a-z 0-9 . _ / -`)
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
const tripwire = path.join(tmp, 'herdr-was-called')
fs.writeFileSync(path.join(bin, 'herdr'), `#!/bin/sh\n: > '${tripwire.replaceAll("'", "'\\''")}'\nexit 0\n`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
const scratchTmp = path.join(tmp, 't'); fs.mkdirSync(scratchTmp)
// Clause 2's fixtures, in two tables 3n checks every key of. C holds what the hook is handed: append(record, n) writes
// round n's line into a record and appendToken also runs the publish; garbage, empty and nullInput are payloads it
// cannot read; latchGarbage a latch it cannot parse, latchObject one that parses to an object, not an array. D holds each file, link and dir the hook reads, by path, assigned
// where it is built below.
const C = {
  append: (record, n) => `echo '${LINE(n)}' >> ${record}`,
  appendToken: (record, n) => `echo '${LINE(n)}' >> ${record} && ${TOKEN(n)}`,
  garbage: '{not json',
  empty: '',
  nullInput: { session_id: 's5', tool_name: 'Bash', tool_input: null },
  latchGarbage: '{not json',
  latchObject: '{"round":3}',
}
// Every file, link and dir the cases below hand the hook is registered in D as it is built, and 3h and 3i prove each
// one by reading the disk. The other literals in clause 2 are where a fixture is judged, not fixtures: the environment
// (TMPDIR, the herdr variables, a cwd), a session id, and the payload envelope (agent_id, tool_name).
const D = { rec: path.join(durable, 'r.md'), recTmp: path.join(durable, 'rt.md') }
const { rec, recTmp } = D
fs.writeFileSync(rec, '# r\n- gate: ~/gates/g.out exit=0\n')
fs.writeFileSync(recTmp, `# r\n- gate: ${scratchTmp}/scratchpad/gate.out exit=0\n`)
const IN = { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: scratchTmp, HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'p1' }
// The tripwire must be the herdr a child finds and must leave its marker when run (a noexec temp dir would let a later
// herdr run unseen): run it once through PATH, then clear the marker, and refuse the file if it did not.
// The stub is run by its own path, so a stub the temp dir cannot execute fails here and no other herdr starts; then
// the shell's lookup through the same PATH must name that stub.
{
  const stubHerdr = path.join(bin, 'herdr')
  const t = spawnSync(stubHerdr, [], { env: IN })
  if (t.error || t.signal || t.status !== 0 || !fs.existsSync(tripwire)) throw new Error(`the tripwire ${stubHerdr} did not run`)
  fs.rmSync(tripwire)
  const found = spawnSync('sh', ['-c', 'command -v herdr'], { env: IN, encoding: 'utf8' })
  if (found.error || found.stdout.trim() !== stubHerdr) throw new Error(`herdr on the hook's PATH is not ${stubHerdr}`)
}
delete IN.DCTR_VIEW_REQUEST_DIR
// A preload that writes to stdout as macOS does to a pipe: past 64 KB the rest goes out asynchronously, so a process
// that exits before the write's callback loses it. On Linux a pipe write is synchronous and never cut short.
const asyncPipe = path.join(tmp, 'async-pipe.mjs')
fs.writeFileSync(asyncPipe, "const w = process.stdout.write.bind(process.stdout)\n" +
  "process.stdout.write = (c, e, cb) => { if (typeof e === 'function') [cb, e] = [e, undefined]\n" +
  "  const b = Buffer.from(c, e); if (b.length <= 65536) return w(b, cb)\n" +
  "  w(b.subarray(0, 65536)); setImmediate(() => w(b.subarray(65536), cb)); return false }\n")
const run = (stdin, env = {}, pipe = false) => {
  const r = spawnSync('node', [...(pipe ? ['--import', pathToFileURL(asyncPipe).href] : []), hook], { input: typeof stdin === 'string' ? stdin : JSON.stringify(stdin), env: { ...IN, ...env }, encoding: 'utf8' })
  // A hook that never started or was killed is thrown, never handed to an assertion, so neither can read as a catch.
  if (r.error) throw r.error
  if (r.signal) throw new Error(`the hook was killed by ${r.signal}`)
  return { code: r.status, out: r.stdout, err: r.stderr }
}
const pay = (session, command, more = {}) => ({ hook_event_name: 'PreToolUse', session_id: session, cwd: durable, tool_name: 'Bash', tool_input: { command }, ...more })
// The old selftest's two checks on a run, each conjunct its own assert: exit 0 and stdout one PreToolUse deny of exactly
// that shape whose reason holds each phrase, which parses (the behaviour 2o is about); and exit 0 with no output.
const denied = (r, ...has) => {
  const at = JSON.stringify(r).slice(0, 2000)
  assert.equal(r.code, 0, at)
  let j
  assert.doesNotThrow(() => { j = JSON.parse(r.out) }, `stdout is not one JSON value: ${at}`)
  assert.deepStrictEqual(Object.keys(j), ['hookSpecificOutput'], at)
  const h = j.hookSpecificOutput
  assert.deepStrictEqual(Object.keys(h).sort(), ['hookEventName', 'permissionDecision', 'permissionDecisionReason'], at)
  assert.equal(h.hookEventName, 'PreToolUse', at)
  assert.equal(h.permissionDecision, 'deny', at)
  for (const x of has) assert.ok(h.permissionDecisionReason.includes(x), `the reason lacks ${JSON.stringify(x)}: ${at}`)
}
const allowed = (r, name = '') => { assert.equal(r.code, 0, `${name} ${JSON.stringify(r)}`); assert.equal(r.out, '', `${name} ${JSON.stringify(r)}`) }

test('2a: C.append of round 3 into rec (no publish) in session s1 is denied with the exact PreToolUse shape, naming the missing dctr-token.mjs run, ONE Bash call and "this guard refuses round 3 once."', () => {
  denied(run(pay('s1', C.append(rec, 3))), 'does not run dctr-token.mjs', 'ONE Bash call', 'Fix it and repeat the write; this guard refuses round 3 once.')
})

test('2b: in session s1 after 2a, the identical C.append of round 3 is allowed, C.append of round 4 is denied naming round 4, and the round 3 call in session s2 is denied', () => {
  const again = run(pay('s1', C.append(rec, 3))), r4 = run(pay('s1', C.append(rec, 4))), other = run(pay('s2', C.append(rec, 3)))
  allowed(again)
  denied(r4, 'round 4')
  denied(other)
})

test('2c: after 2a and 2b the latch file is roundguard.json in session s1\'s state directory dctr-s1 under TMPDIR', () => {
  assert.ok(fs.existsSync(path.join(scratchTmp, 'dctr-s1', 'roundguard.json')), fs.readdirSync(scratchTmp).join(','))
})

test('2d: C.appendToken of round 3 into rec (a durable ~/ gate) is allowed; into recTmp (a gate under TMPDIR/scratchpad) it is denied naming the path and an appended correction', () => {
  const ok = run(pay('s3', C.appendToken(rec, 3)))
  const tmpRec = run(pay('s3', C.appendToken(recTmp, 3)))
  allowed(ok)
  denied(tmpRec, 'scratchpad/gate.out lies under', 'append a correction line')
})

test('2e: in session s4, C.append of round 3 into rec is allowed (no output, exit 0) with HERDR_ENV, HERDR_WORKSPACE_ID or HERDR_PANE_ID empty, with DCTR_VIEW_REQUEST_DIR set and with an agent_id, a Read of rec is allowed, and no s4 latch is written', () => {
  const cmd = C.append(rec, 3)
  const cases = [
    ['HERDR_ENV unset', run(pay('s4', cmd), { HERDR_ENV: '' })],
    ['no HERDR_WORKSPACE_ID', run(pay('s4', cmd), { HERDR_WORKSPACE_ID: '' })],
    ['no HERDR_PANE_ID', run(pay('s4', cmd), { HERDR_PANE_ID: '' })],
    ['DCTR_VIEW_REQUEST_DIR set', run(pay('s4', cmd), { DCTR_VIEW_REQUEST_DIR: tmp })],
    ['agent_id present', run(pay('s4', cmd, { agent_id: 'a1', agent_type: 'general-purpose' }))],
    ['tool is Read', run({ ...pay('s4', cmd), tool_name: 'Read', tool_input: { file_path: rec } })],
  ]
  for (const [n, r] of list(cases)) allowed(r, n)
  assert.ok(!fs.existsSync(path.join(scratchTmp, 'dctr-s4', 'roundguard.json')))
})

test('2f: the payloads C.garbage (not JSON), C.nullInput (a null tool_input) and C.empty are each allowed', () => {
  const garbage = run(C.garbage), nullInput = run(C.nullInput), empty = run(C.empty)
  allowed(garbage, 'garbage')
  allowed(nullInput, 'nullInput')
  allowed(empty, 'empty')
})

test('2g: C.append of round 3 into rec is allowed with TMPDIR the file notDir (s6), with the latch badLatch holding C.latchGarbage (s7), and with no latch yet in the mode-0500 state dir roDir (s9; as root that run is not made)', () => {
  const notDir = D.notDir = path.join(tmp, 'a-file'); fs.writeFileSync(notDir, 'x')
  const cmd = C.append(rec, 3)
  const a = run(pay('s6', cmd), { TMPDIR: notDir })
  D.badLatch = path.join(scratchTmp, 'dctr-s7', 'roundguard.json')
  fs.mkdirSync(path.dirname(D.badLatch), { recursive: true }); fs.writeFileSync(D.badLatch, C.latchGarbage)
  const b = run(pay('s7', cmd))
  // No latch yet (the read finds nothing) and a state directory the hook cannot write into: the write half fails alone.
  // As root a mode does not stop the write, so there the case is not run (it would refuse and read as a regression).
  const ro = D.roDir = path.join(scratchTmp, 'dctr-s9'); fs.mkdirSync(ro); fs.chmodSync(ro, 0o500)
  const c = process.getuid?.() === 0 ? { code: 0, out: '' } : run(pay('s9', cmd))
  // Left at 0500: 3h reads the mode, and removing an empty dir needs only its parent writable.
  allowed(a, 'TMPDIR a file')
  allowed(b, 'latch not JSON')
  allowed(c, 'state dir read-only')
})

test('2i: C.appendToken of round 3 into recLink (its gate .doctrine/records/gates/r1.out.result a symlink into TMPDIR) is denied naming that path; into recReal (a real file at r2.out.result, and a .jsonl under TMPDIR) it is allowed', () => {
  const gates = path.join(durable, '.doctrine', 'records', 'gates'); fs.mkdirSync(gates, { recursive: true })
  const real = path.join(scratchTmp, 'scratchpad'); fs.mkdirSync(real, { recursive: true }); fs.writeFileSync(path.join(real, 'r1.out.result'), 'exit=0\n')
  D.gateLink = path.join(gates, 'r1.out.result'); D.gateReal = path.join(gates, 'r2.out.result')
  fs.symlinkSync(path.join(real, 'r1.out.result'), D.gateLink)
  fs.writeFileSync(D.gateReal, 'exit=0\n')
  const recLink = D.recLink = path.join(durable, 'rl.md'), recReal = D.recReal = path.join(durable, 'rr.md')
  fs.writeFileSync(recLink, '# r\n- gate: .doctrine/records/gates/r1.out.result\n')
  fs.writeFileSync(recReal, '# r\n- gate: .doctrine/records/gates/r2.out.result\n- seat ' + scratchTmp + '/agent.jsonl\n')
  const link = run(pay('s8', C.appendToken(recLink, 3))), plain = run(pay('s8', C.appendToken(recReal, 3)))
  denied(link, '.doctrine/records/gates/r1.out.result', 'lies under')
  allowed(plain)
})

// F-B: TMPDIR is a link (as /tmp and $TMPDIR are on macOS) from one durable-looking dir to another, so `$TMPDIR/g.out`
// resolves to a path under the link's target and under no tmp dir written as such.
const linkTmp = path.join(durable, 'linktmp'), realTmp = path.join(durable, 'realtmp')
fs.mkdirSync(realTmp); fs.symlinkSync(realTmp, linkTmp); fs.writeFileSync(path.join(realTmp, 'g.out'), 'ok\n')
Object.assign(D, { linkTmp, realTmp })
const recEnv = D.recEnv = path.join(durable, 're.md'), recEnvDur = D.recEnvDur = path.join(durable, 'red.md')
fs.writeFileSync(recEnv, '# r\n- gate: $TMPDIR/g.out exit=0\n'); fs.writeFileSync(recEnvDur, `# r\n- gate: ${durable}/kept/g.out exit=0\n`)
// F-C: gates/r1.out -> r1-hop.out (relative, same dir) -> <TMPDIR>/gone/r1.out, a scratchpad since wiped; its twin
// gates/r2.out -> <durable>/gone/r2.out, also dangling, under no tmp dir.
const gatesC = path.join(durable, 'c', 'gates'); fs.mkdirSync(gatesC, { recursive: true })
const goneTmp = path.join(scratchTmp, 'gone'); fs.mkdirSync(goneTmp)
fs.symlinkSync(path.join(goneTmp, 'r1.out'), path.join(gatesC, 'r1-hop.out')); fs.symlinkSync('r1-hop.out', path.join(gatesC, 'r1.out'))
fs.symlinkSync(path.join(durable, 'gone', 'r2.out'), path.join(gatesC, 'r2.out'))
fs.rmSync(goneTmp, { recursive: true })
Object.assign(D, { chainLink: path.join(gatesC, 'r1.out'), durableDangle: path.join(gatesC, 'r2.out') })
const recDangle = D.recDangle = path.join(durable, 'c', 'rd.md'), recDangleDur = D.recDangleDur = path.join(durable, 'c', 'rdd.md')
fs.writeFileSync(recDangle, R.relGate); fs.writeFileSync(recDangleDur, '# r\n- gate: gates/r2.out exit=0\n')
// F-D: a .log.result linked into TMPDIR, and a durable x.result beside a .jsonl under TMPDIR.
const recordsD = path.join(durable, 'd', '.doctrine', 'records'); fs.mkdirSync(recordsD, { recursive: true })
fs.writeFileSync(path.join(scratchTmp, 'gate-r1-npm-test.log.result'), 'exit=0\n')
fs.symlinkSync(path.join(scratchTmp, 'gate-r1-npm-test.log.result'), path.join(recordsD, 'gate-r1-npm-test.log.result'))
fs.writeFileSync(path.join(recordsD, 'x.result'), 'exit=0\n')
Object.assign(D, { logResultLink: path.join(recordsD, 'gate-r1-npm-test.log.result'), durableResult: path.join(recordsD, 'x.result') })
const recLog = D.recLog = path.join(durable, 'd', 'rl.md'), recResult = D.recResult = path.join(durable, 'd', 'rx.md')
fs.writeFileSync(recLog, '# r\n- gate `.doctrine/records/gate-r1-npm-test.log.result` reads `exit=0`\n')
fs.writeFileSync(recResult, `# r\n- gate \`.doctrine/records/x.result\` reads \`exit=0\`\n- seat ${scratchTmp}/agent.jsonl\n`)

test('2j: with TMPDIR the symlink linkTmp, C.appendToken of round 3 into recEnv ($TMPDIR/g.out) is denied, resolving under the link\'s real target realTmp; into recEnvDur (a gate beside that target, under no tmp dir) it is allowed', () => {
  const throughLink = run(pay('s10', C.appendToken(recEnv, 3)), { TMPDIR: linkTmp })
  const plain = run(pay('s10', C.appendToken(recEnvDur, 3)), { TMPDIR: linkTmp })
  denied(throughLink, `$TMPDIR/g.out (resolves to ${realTmp}/g.out) lies under ${realTmp}`)
  allowed(plain)
})

test('2k: from cwd durable/c, C.appendToken of round 3 into recDangle (gates/r1.out, a chain of links ending in a wiped TMPDIR dir) is denied, resolving to the missing target; into recDangleDur (gates/r2.out, a dangling link into a durable dir) it is allowed', () => {
  const cwd = path.join(durable, 'c')
  const gone = run(pay('s11', C.appendToken(recDangle, 3), { cwd })), dur = run(pay('s11', C.appendToken(recDangleDur, 3), { cwd }))
  denied(gone, `gates/r1.out (resolves to ${goneTmp}/r1.out) lies under`)
  allowed(dur)
})

test('2l: from cwd durable/d, C.appendToken of round 3 into recLog (a .log.result linked into TMPDIR) is denied naming it; into recResult (a durable x.result and a .jsonl under TMPDIR) it is allowed', () => {
  const cwd = path.join(durable, 'd')
  const log = run(pay('s12', C.appendToken(recLog, 3), { cwd })), x = run(pay('s12', C.appendToken(recResult, 3), { cwd }))
  denied(log, '.doctrine/records/gate-r1-npm-test.log.result', 'lies under')
  allowed(x)
})

// R3-A: the orchestrator's form, run from a cwd that is not the record's repo. proj's record names gates/r1.out, a link
// into TMPDIR; proj2's names a real file at the same path. The call's own cwd holds a record of the same relative
// name that names nothing, which is what a guard reading the wrong record sees.
const projA = path.join(durable, 'proj'), projB = path.join(durable, 'proj2'), elsewhere = path.join(durable, 'elsewhere')
for (const d of [projA, projB, elsewhere]) fs.mkdirSync(path.join(d, '.doctrine', 'records'), { recursive: true })
for (const d of [projA, projB]) fs.mkdirSync(path.join(d, 'gates'))
fs.writeFileSync(path.join(scratchTmp, 'r1-a.out'), 'ok\n'); fs.symlinkSync(path.join(scratchTmp, 'r1-a.out'), path.join(projA, 'gates', 'r1.out'))
fs.writeFileSync(path.join(projB, 'gates', 'r1.out'), 'ok\n')
for (const d of [projA, projB]) fs.writeFileSync(path.join(d, '.doctrine', 'records', 'e1.md'), R.relGate)
fs.writeFileSync(path.join(elsewhere, '.doctrine', 'records', 'e1.md'), R.fresh)
Object.assign(D, { projA, projB, elsewhere, recA: path.join(projA, '.doctrine', 'records', 'e1.md'), recB: path.join(projB, '.doctrine', 'records', 'e1.md') })
// H.orch with its cd moved to a scratch repo.
const orch = (dir) => H.orch[1].command.replace('/home/u/proj', dir)

test('2m: H.orch with its cd moved to projA (record naming gates/r1.out, a link into TMPDIR), run from cwd elsewhere, is denied naming gates/r1.out (resolves to ...) and an appended correction; moved to projB (a real file there) it is allowed', () => {
  const a = run(pay('s13', orch(projA), { cwd: elsewhere })), b = run(pay('s13', orch(projB), { cwd: elsewhere }))
  denied(a, 'gates/r1.out (resolves to', 'append a correction line')
  allowed(b)
})

// R3-B: gates/r1.out -> hop/../r1.out with hop -> <TMPDIR>/nest lands in TMPDIR; <TMPDIR>/fh/r1.out ->
// <TMPDIR>/fh/hop/../r1.out with hop -> a durable dir lands outside every tmp dir.
const bDir = path.join(durable, 'b'), bGates = path.join(bDir, 'gates'), nest = path.join(scratchTmp, 'nest'), fh = path.join(scratchTmp, 'fh'), b2x = path.join(durable, 'b2', 'x')
for (const d of [bGates, nest, fh, b2x]) fs.mkdirSync(d, { recursive: true })
fs.symlinkSync(nest, path.join(bGates, 'hop')); fs.symlinkSync('hop/../r1.out', path.join(bGates, 'r1.out')); fs.writeFileSync(path.join(scratchTmp, 'r1.out'), 'ok\n')
fs.symlinkSync(b2x, path.join(fh, 'hop')); fs.symlinkSync(`${fh}/hop/../r1.out`, path.join(fh, 'r1.out')); fs.writeFileSync(path.join(durable, 'b2', 'r1.out'), 'ok\n')
const recUp = path.join(bDir, 'ru.md'), recBack = path.join(bDir, 'rb.md')
fs.writeFileSync(recUp, R.relGate); fs.writeFileSync(recBack, `# r\n- gate: ${fh}/r1.out exit=0\n`)
Object.assign(D, { recUp, recBack, upLink: path.join(bGates, 'r1.out'), backLink: path.join(fh, 'r1.out') })

test('2n: from cwd durable/b, C.appendToken of round 3 into recUp (gates/r1.out -> hop/../r1.out, hop into TMPDIR) is denied, resolving to TMPDIR/r1.out; into recBack (a TMPDIR path whose target climbs out through a link to a durable dir) it is allowed', () => {
  const up = run(pay('s14', C.appendToken(recUp, 3), { cwd: bDir })), back = run(pay('s14', C.appendToken(recBack, 3), { cwd: bDir }))
  denied(up, `gates/r1.out (resolves to ${scratchTmp}/r1.out) lies under`)
  allowed(back)
})

test('2o: with CLAUDE_PLUGIN_ROOT longRoot, C.append of round 3 into rec prints the whole deny, over 64 KB, which parses and names node <longRoot>/hooks/dctr-token.mjs, plainly and with its pipe written as on macOS', () => {
  const long = run(pay('s15', C.append(rec, 3)), { CLAUDE_PLUGIN_ROOT: longRoot })
  // The same refusal written to its pipe as macOS does, so it is cut short on any host unless the hook waits for the write.
  const longPipe = run(pay('s15p', C.append(rec, 3)), { CLAUDE_PLUGIN_ROOT: longRoot }, true)
  denied(long, `node ${longRoot}/hooks/dctr-token.mjs`)
  assert.ok(long.out.length > 65536, `exit ${long.code}, ${long.out.length} bytes`)
  denied(longPipe, `node ${longRoot}/hooks/dctr-token.mjs`)
})

test('2p: in session s10, C.append of round 3 into rec is denied, then C.append of round 3 into recOther (another record, no gate) is denied too, and then the identical call into rec is allowed', () => {
  const recOther = D.recOther = path.join(durable, 'ro.md'); fs.writeFileSync(recOther, '# r\n')
  const first = run(pay('s10', C.append(rec, 3))), other = run(pay('s10', C.append(recOther, 3)))
  denied(first, 'round 3')
  denied(other, 'round 3')
  allowed(run(pay('s10', C.append(rec, 3))), 'rec retried after recOther')
})

test('2q: C.append of round 3 into rec in session s11, its latch objLatch holding C.latchObject, is allowed', () => {
  D.objLatch = path.join(scratchTmp, 'dctr-s11', 'roundguard.json')
  fs.mkdirSync(path.dirname(D.objLatch), { recursive: true }); fs.writeFileSync(D.objLatch, C.latchObject)
  allowed(run(pay('s11', C.append(rec, 3))), 'latch an object')
})

test('2h: across every run of 2a to 2q the tripwire herdr on PATH was called zero times', () => {
  assert.ok(!fs.existsSync(tripwire), 'the tripwire herdr ran')
})

// ---------------------------------------------------------------- clause 3: the fixtures carry their defects

// The registry: each proof obtains its fixture through prove(), which records `<table>.<key>`; 3n enumerates every key
// of C and D at run time and every BASH entry, and names each one no proof here obtained.
// F, G and H enter the registry as copies holding only their BASH entries, the keys this file proves; the fast file
// proves the rest of them.
const bashOnly = (t, tab) => Object.fromEntries(Object.entries(tab).filter(([k]) => BASH.includes(`${t}.${k}`)))
const TABLES = { C, D, F: bashOnly('F', F), G: bashOnly('G', G), H: bashOnly('H', H) }
const proved = new Set()
const prove = (table, key) => {
  if (!Object.hasOwn(TABLES[table] ?? {}, key)) throw new Error(`no fixture ${table}.${key}`)
  proved.add(`${table}.${key}`)
  return TABLES[table][key]
}
// Whether a path lies under a dir.
const inside = (p, d) => p === d || p.startsWith(d.endsWith('/') ? d : d + '/')

test('3c: without the guard: D.rec names no gate-shaped path under a tmp dir', () => {
  assert.ok(!/(\/tmp|\/var\/tmpx)\/\S*\.(out|output)\b/.test(fs.readFileSync(prove('D', 'rec'), 'utf8')))
})

test('3h: without the guard: durable and the home dir lie outside every tmp dir, D.rec names ~/gates/g.out, D.recTmp a gate under TMPDIR (inside this file\'s tmp dir), D.notDir is a file, D.badLatch is C.latchGarbage and not JSON, D.objLatch is C.latchObject and parses to a non-array, D.recOther names no gate, D.roDir has mode 0500, C.garbage and C.latchGarbage do not parse, C.empty is empty and C.nullInput has a null tool_input', () => {
  // Clause 2's disk fixtures (D), read here with lstat, readlink, readFileSync and the kernel's realpath, never through
  // the hook.
  const text = (k) => fs.readFileSync(prove('D', k), 'utf8')
  const tmpRoots = ['/tmp', os.tmpdir()].map((d) => fs.realpathSync.native(d))
  assert.ok(!tmpRoots.some((d) => inside(fs.realpathSync.native(durable), d)), durable)
  assert.ok(!tmpRoots.some((d) => inside(os.homedir(), d)), os.homedir())
  assert.ok(text('rec').includes('~/gates/g.out'))
  assert.ok(text('recTmp').includes(`${scratchTmp}/scratchpad/gate.out`))
  assert.ok(inside(scratchTmp, tmp))
  assert.ok(fs.lstatSync(prove('D', 'notDir')).isFile())
  const bad = text('badLatch'); assert.throws(() => JSON.parse(bad), SyntaxError)
  assert.equal(fs.statSync(prove('D', 'roDir')).mode & 0o777, 0o500)
  // Each fixture obtained before the parse, so a missing one fails here rather than passing as a parse error.
  for (const k of ['garbage', 'latchGarbage']) { const v = prove('C', k); assert.throws(() => JSON.parse(v), SyntaxError, k) }
  assert.equal(text('badLatch'), C.latchGarbage)
  assert.equal(text('objLatch'), prove('C', 'latchObject'))
  assert.equal(Array.isArray(JSON.parse(C.latchObject)), false)
  assert.equal(text('recOther'), '# r\n')
  assert.equal(prove('C', 'empty'), '')
  assert.equal(prove('C', 'nullInput').tool_input, null)
})

test('3i: without the guard: D.gateLink, D.logResultLink and projA\'s gate link into TMPDIR, D.gateReal, D.durableResult and projB\'s gate are plain files, D.linkTmp links to D.realTmp outside every tmp dir, D.chainLink is r1-hop.out then a missing path under TMPDIR, D.durableDangle a missing durable path, D.upLink hop/../r1.out with hop into TMPDIR, D.backLink climbs out of TMPDIR through a link to a durable dir, elsewhere\'s record names no gate, and each record names the path its case judges', () => {
  const text = (k) => fs.readFileSync(prove('D', k), 'utf8')
  const link = (k) => { const p = prove('D', k); return fs.lstatSync(p).isSymbolicLink() ? fs.readlinkSync(p) : null }
  const plainFile = (k) => { const p = prove('D', k); return !fs.lstatSync(p).isSymbolicLink() && fs.statSync(p).isFile() }
  const tmpRoots = ['/tmp', os.tmpdir()].map((d) => fs.realpathSync.native(d))
  assert.ok(inside(link('gateLink'), scratchTmp))
  assert.ok(plainFile('gateReal'))
  assert.ok(text('recLink').includes('.doctrine/records/gates/r1.out.result'))
  assert.equal(path.join(durable, '.doctrine/records/gates/r1.out.result'), prove('D', 'gateLink'))
  assert.ok(text('recReal').includes('.doctrine/records/gates/r2.out.result'))
  assert.ok(text('recReal').includes(`${scratchTmp}/agent.jsonl`))
  assert.equal(link('linkTmp'), prove('D', 'realTmp'))
  assert.ok(!tmpRoots.some((d) => inside(prove('D', 'realTmp'), d)))
  assert.ok(fs.existsSync(path.join(realTmp, 'g.out')))
  assert.ok(text('recEnv').includes('$TMPDIR/g.out'))
  assert.ok(text('recEnvDur').includes(`${durable}/kept/g.out`))
  assert.equal(link('chainLink'), 'r1-hop.out')
  assert.ok(inside(fs.readlinkSync(path.join(gatesC, 'r1-hop.out')), scratchTmp))
  assert.ok(!fs.existsSync(fs.readlinkSync(path.join(gatesC, 'r1-hop.out'))))
  assert.ok(inside(link('durableDangle'), durable))
  assert.ok(!fs.existsSync(link('durableDangle')))
  assert.ok(text('recDangle').includes('gates/r1.out'))
  assert.ok(text('recDangleDur').includes('gates/r2.out'))
  assert.ok(inside(link('logResultLink'), scratchTmp))
  assert.ok(plainFile('durableResult'))
  assert.ok(text('recLog').includes('.doctrine/records/gate-r1-npm-test.log.result'))
  assert.ok(text('recResult').includes('.doctrine/records/x.result'))
  assert.ok(text('recResult').includes(`${scratchTmp}/agent.jsonl`))
  assert.ok(text('recA').includes('gates/r1.out'))
  assert.ok(text('recB').includes('gates/r1.out'))
  assert.ok(inside(fs.realpathSync.native(path.join(prove('D', 'projA'), 'gates', 'r1.out')), scratchTmp))
  assert.ok(!fs.lstatSync(path.join(prove('D', 'projB'), 'gates', 'r1.out')).isSymbolicLink())
  assert.ok(!/gate/.test(fs.readFileSync(path.join(prove('D', 'elsewhere'), '.doctrine', 'records', 'e1.md'), 'utf8')))
  assert.equal(link('upLink'), 'hop/../r1.out')
  assert.equal(fs.realpathSync.native(prove('D', 'upLink')), path.join(scratchTmp, 'r1.out'))
  assert.ok(text('recUp').includes('gates/r1.out'))
  assert.equal(link('backLink'), `${fh}/hop/../r1.out`)
  assert.equal(fs.realpathSync.native(prove('D', 'backLink')), path.join(durable, 'b2', 'r1.out'))
  assert.ok(text('recBack').includes(`${fh}/r1.out`))
})

test('3m: without the guard, under real bash with a stub node: each twin with the publish (H.hereString, H.arith, F.dateQuotedToken, G.delimDashToken, G.delimDoubleToken, G.delimTabToken, G.printfToken, G.printfFmtToken, G.heredocDollarTToken with the publish on the <<EOF && line, G.heredocDollarTAfter with it after EOF, F.inTextGate, C.appendToken) writes its round line and runs the publish, each refused one (H.hereStringNoToken, G.delimDash, G.delimDouble, G.delimTab, G.printfNoToken, G.printfFmtNoToken, G.printfFmtRev, G.heredocDollarT, C.append) writes it and runs none, H.orch and H.kitDurable, run from another cwd, write the record under their cd target, G.printfTmpGate writes the line `- gate /tmp/x/r2.out` and G.echoTabTmpGate the line `- gate<TAB>/tmp/x/r2.out`, and G.heredocEscTick and G.heredocEscTickHome carry \\` and write their gate path in plain backticks beside a round line', () => {
  // The shell's own reading, without the guard: each command run by real bash with a stub `node` first on PATH that
  // prints its argv, the record paths moved into a scratch dir. RAN is a publish the shell really runs.
  const stub = path.join(tmp, 'stub'); fs.mkdirSync(stub)
  fs.writeFileSync(path.join(stub, 'node'), '#!/bin/sh\necho "RAN $*"\n'); fs.chmodSync(path.join(stub, 'node'), 0o755)
  const sh = (cmd, cwd) => {
    fs.mkdirSync(cwd, { recursive: true })
    const r = spawnSync('bash', ['-c', cmd], { cwd, encoding: 'utf8', env: { ...process.env, BASH_ENV: '', ENV: '', PATH: `${stub}:${process.env.PATH}` } })
    // A bash that never started or was killed is thrown, never read as a fixture outcome.
    if (r.error || r.signal) throw r.error ?? new Error(`bash was killed by ${r.signal}: ${cmd}`)
    return { out: r.stdout, code: r.status }
  }
  const box = path.join(durable, 'bash'), recB = path.join(box, 'r.md')
  fs.mkdirSync(path.join(box, '.doctrine', 'records'), { recursive: true })
  const moved = (f) => f[1].command.split(REC).join(recB)
  const ranRound = (n, f, cwd = box, rec = recB) => {
    fs.rmSync(rec, { force: true })
    const r = sh(f, cwd), text = fs.existsSync(rec) ? fs.readFileSync(rec, 'utf8') : ''
    return { ran: r.out.includes(`RAN /p/hooks/dctr-token.mjs ${n} 0 0`), round: isRound(text), out: r.out }
  }
  const twins = [
    ['hereString', ranRound(3, prove('H', 'hereString')[1].command, box, path.join(box, 'r.md')), true],
    ['hereStringNoToken', ranRound(3, prove('H', 'hereStringNoToken')[1].command, box, path.join(box, 'r.md')), false],
    ['arith', ranRound(3, prove('H', 'arith')[1].command, box, path.join(box, 'r.md')), true],
    ['dateQuotedToken', ranRound(3, moved(prove('F', 'dateQuotedToken'))), true],
    ['delimDashToken', ranRound(4, moved(prove('G', 'delimDashToken'))), true],
    ['delimDoubleToken', ranRound(4, moved(prove('G', 'delimDoubleToken'))), true],
    ['delimTabToken', ranRound(4, moved(prove('G', 'delimTabToken'))), true],
    ['delimDash', ranRound(4, moved(prove('G', 'delimDash'))), false],
    ['delimDouble', ranRound(4, moved(prove('G', 'delimDouble'))), false],
    ['delimTab', ranRound(4, moved(prove('G', 'delimTab'))), false],
    // RT6-1 and MR6-B1(d): the printf form and the T=$(date) heredoc form, the publish on the `<<EOF &&` line or after
    // EOF, each beside its refused twin.
    ['printfToken', ranRound(1, prove('G', 'printfToken')[1].command, box, path.join(box, 'rec.md')), true],
    ['printfNoToken', ranRound(1, prove('G', 'printfNoToken')[1].command, box, path.join(box, 'rec.md')), false],
    ['heredocDollarTToken', ranRound(1, prove('G', 'heredocDollarTToken')[1].command, box, path.join(box, RT)), true],
    ['heredocDollarTAfter', ranRound(1, prove('G', 'heredocDollarTAfter')[1].command, box, path.join(box, RT)), true],
    ['heredocDollarT', ranRound(1, prove('G', 'heredocDollarT')[1].command, box, path.join(box, RT)), false],
    ['printfFmtToken', ranRound(1, prove('G', 'printfFmtToken')[1].command, box, path.join(box, RT)), true],
    ['printfFmtNoToken', ranRound(1, prove('G', 'printfFmtNoToken')[1].command, box, path.join(box, RT)), false],
    ['printfFmtRev', ranRound(1, prove('G', 'printfFmtRev')[1].command, box, path.join(box, RT)), false],
    ['inTextGate', ranRound(3, moved(prove('F', 'inTextGate'))), true],
    // C's two builders, as every clause-2 call uses them.
    ['C.appendToken', ranRound(3, prove('C', 'appendToken')(recB, 3)), true],
    ['C.append', ranRound(3, prove('C', 'append')(recB, 3)), false],
  ]
  const projX = path.join(box, 'proj'), kitX = path.join(box, 'fixture'), away = path.join(box, 'away')
  fs.mkdirSync(path.join(projX, '.doctrine', 'records'), { recursive: true }); fs.mkdirSync(path.join(kitX, '.doctrine', 'records'), { recursive: true })
  const orchRun = ranRound(3, prove('H', 'orch')[1].command.replace('/home/u/proj', projX), away, path.join(projX, '.doctrine', 'records', 'e1.md'))
  const kitRun = ranRound(1, prove('H', 'kitDurable')[1].command.replace('/home/u/fixture', kitX), away, path.join(kitX, '.doctrine', 'records', 'truncate.md'))
  // F-A under the shell: printf and echo -e decode the escape, so the gate path lands on a line of its own.
  const decodedLine = (f, want) => { fs.rmSync(path.join(box, 'rec.md'), { force: true }); sh(f[1].command, box); return fs.readFileSync(path.join(box, 'rec.md'), 'utf8').split('\n').includes(want) }
  const glued = [['printfTmpGate', '- gate /tmp/x/r2.out'], ['echoTabTmpGate', '- gate\t/tmp/x/r2.out']].map(([k, want]) => [k, decodedLine(prove('G', k), want)])
  // MR12-B1 under the shell: the escaped backticks reach the record unescaped, and the command really carries \`.
  const unescaped = (f, want) => { const p = path.join(box, RT); fs.rmSync(p, { force: true }); sh(f[1].command, box); const r = fs.readFileSync(p, 'utf8'); return { tick: f[1].command.includes('\\`'), want: r.includes(want), plain: !r.includes('\\`'), round: r.split('\n').some(isRound) } }
  const escaped = [['heredocEscTick', '`/tmp/x/r3.out`'], ['heredocEscTickHome', '`/home/u/r/r3.out`']].map(([k, want]) => [k, unescaped(prove('G', k), want)])
  for (const [k, r, ran] of list([...twins, ['orch', orchRun, true], ['kit', kitRun, true]])) {
    assert.equal(r.ran, ran, `${k}: ${JSON.stringify(r)}`)
    assert.ok(r.round, `${k}: ${JSON.stringify(r)}`)
  }
  for (const [k, onItsLine] of glued) assert.ok(onItsLine, k)
  for (const [k, e] of escaped) assert.deepStrictEqual(e, { tick: true, want: true, plain: true, round: true }, k)
  assert.ok(!fs.existsSync(path.join(away, '.doctrine')))
})

test('3s: without the guard: under the pipe preload a 200,000-byte write followed at once by exit is cut short, and one that exits in its callback is whole', () => {
  // The pipe preload emulates what it claims: past 64 KB, a write followed at once by exit is cut short and one that
  // exits in its callback is whole, on any host.
  const piped = (code) => { const r = spawnSync('node', ['--import', pathToFileURL(asyncPipe).href, '-e', code], { encoding: 'utf8' }); if (r.error || r.signal || r.status !== 0) throw r.error ?? new Error(`the piped child ended with ${r.signal ?? r.status}`); return r.stdout.length }
  const p = { exitAtOnce: piped("process.stdout.write('x'.repeat(200000)); process.exit(0)"), exitInCallback: piped("process.stdout.write('x'.repeat(200000), () => process.exit(0))") }
  assert.ok(p.exitAtOnce < 200000, JSON.stringify(p))
  assert.equal(p.exitInCallback, 200000)
})

test('3n: every key of the registry (C, D and the BASH entries of F, G and H) and every BASH entry was obtained by a proof above through prove()', () => {
  // The whole registry, as the old 3n read it, beside C, D and BASH as defined, every unproved name collected before
  // the emptiness checks.
  const names = new Set([...unproved(TABLES, proved), ...unproved({ C, D }, proved), ...BASH.filter((k) => !proved.has(k))])
  assert.deepStrictEqual([...names], [])
  for (const [t, tab] of rows({ C, D })) list(Object.keys(tab), t)
  list(BASH)
})
