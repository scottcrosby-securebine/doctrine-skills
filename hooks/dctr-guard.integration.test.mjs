// node:test suite driving hooks/dctr-guard.mjs, the orchestrator's write guard (E15 e15-guard), end to end on a fixture
// run: each hook case spawns it with a payload on stdin (JSON, but for 2l's malformed one), a tripwire `herdr` first on PATH and HC_TERMINAL_ID
// removed from the environment, some under a preload (--import) that makes one fs operation throw EIO or stall, makes a
// judgement die or print other text, makes a spawn fail as on EMFILE, or writes stdout as macOS writes to a pipe. It
// also calls guardContext and guardReal from dctr-writeguard.mjs on that tree through emulated case-insensitive and
// case-sensitive volumes, and proves without the guard that the fixtures and the preloads carry what each case needs.
// Every child runs under a timeout that kills it with SIGKILL: the hook's own runs at 30 s, the stalled runs at 15 s,
// the preload proofs at 30 s. Hook cases of one test run at once except where a test reads guard.log lines in the order its
// calls made them, counts each call's lines in a window of its own, or a call must follow the one before it. Files go under one temp directory this file makes under
// os.tmpdir() and removes. Every module-scope table, emptied, trips a test. Each title names the inputs its test runs
// and the outcome it asserts for them, nothing beyond those inputs.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a case means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { guardAllowed, guardContext, guardReal } from './dctr-writeguard.mjs'
import { restoreState } from './dctr-kickoff.mjs'

const HERE = import.meta.dirname
const LIMIT = 30000
// A table's rows, failing when the table is emptied.
const list = (t) => { assert.ok(t.length > 0, 'the fixture table is empty'); return t }
const err = (code) => Object.assign(new Error(code), { code })
const hj = JSON.parse(fs.readFileSync(path.join(HERE, 'hooks.json'), 'utf8'))
const MCP = `mcp${'__'}`, MCP_WRITE = `${MCP}MCP_DOCKER__write_file`, MCP_READ = `${MCP}x__read_thing`

// ---------------------------------------------------------------- the fixture tree

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-guard-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const put = (f, text = '') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
const bin = path.join(tmp, 'bin'), tripwire = path.join(tmp, 'herdr-was-called')
put(path.join(bin, 'herdr'), `#!/bin/sh\ntouch ${JSON.stringify(tripwire)}\nexit 0\n`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)

// The orchestrator's checkout, its run under Records, and its record in a sibling tracking repo, reached by the kickoff.
const orch = path.join(tmp, 'orch'), proj = path.join(tmp, 'proj')
const records = path.join(orch, '.doctrine/records'), run = path.join(records, 'orchestrate')
const record = path.join(proj, 'docs/epics/E1.md')
fs.mkdirSync(path.join(orch, '.git'), { recursive: true }); fs.mkdirSync(path.join(proj, '.git'), { recursive: true })
put(path.join(orch, 'docs/PROJECT.md'), '# Project\n\nRecords: .doctrine/records\n\n## End state\n')
put(path.join(orch, 'SESSION_MEMORY.md'), '# Session memory\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md | state: open\n')
put(path.join(orch, 'docs/handoffs/h.md'), 'phase: `e15-fixture`, state: Open\nrecord: `proj/docs/epics/E1.md`\nwrapper: doctrine-code\n\n# Handoff\n')
put(record, '# E1 record\nWrapper: doctrine:doctrine-code.\n\n- State: Open\n')
for (const d of ['inbox', 'held/lane-a', 'model']) fs.mkdirSync(path.join(run, d), { recursive: true })
// A seat's worktree of its own, outside the orchestrator's checkout, shaped like a repo the guard could mistake for it.
const seatwt = path.join(tmp, 'seatwt')
put(path.join(seatwt, '.git'), `gitdir: ${orch}/.git/worktrees/seatwt\n`)
put(path.join(seatwt, 'docs/PROJECT.md'), '# Project\n\nRecords: .doctrine/records\n')
// A repo with no run: no project file.
const plain = path.join(tmp, 'plain')
fs.mkdirSync(path.join(plain, '.git'), { recursive: true })
// Links under allowed folders: one to a folder outside the checkout, one dangling to a file outside, one into Records.
const outside = path.join(tmp, 'outside')
fs.mkdirSync(outside, { recursive: true })
fs.symlinkSync(outside, path.join(orch, 'docs/handoffs/out'))
fs.symlinkSync(path.join(outside, 'new.txt'), path.join(orch, 'docs/handoffs/dangling'))
fs.symlinkSync(records, path.join(orch, 'link-records'))
// A link whose kernel reading of `deep/../../..` stays in docs/handoffs while its text reading climbs to the checkout.
fs.mkdirSync(path.join(orch, 'docs/handoffs/d1/d2/d3'), { recursive: true })
fs.symlinkSync('d1/d2/d3', path.join(orch, 'docs/handoffs/deep'))
// A repo nested inside the orchestrator's checkout, with no project file of its own.
const inner = path.join(orch, 'inner')
fs.mkdirSync(path.join(inner, '.git'), { recursive: true })
// A checkout whose project file and folders are stored in lower case, with a run of its own. Its own folder name holds
// a capital so a name kept as stored differs from the folded one on any host: ignoresCase stops at a device, so where
// the temp dir is a mount of its own (tmpfs on Linux) nothing above this folder is folded.
const lc = path.join(tmp, 'Lc'), lcRun = path.join(lc, '.doctrine/records/orchestrate')
fs.mkdirSync(path.join(lc, '.git'), { recursive: true }); fs.mkdirSync(lcRun, { recursive: true })
put(path.join(lc, 'docs/project.md'), '# Project\n\nRecords: .doctrine/records\n'); put(path.join(lc, 'session_memory.md'))
fs.mkdirSync(path.join(lc, 'docs/handoffs'), { recursive: true })
// A misnamed run folder, and a link called orchestrate pointing at it.
const misnamed = path.join(orch, 'misnamed'), linkRun = path.join(tmp, 'linkrun/orchestrate')
fs.mkdirSync(misnamed, { recursive: true }); fs.mkdirSync(path.dirname(linkRun), { recursive: true }); fs.symlinkSync(misnamed, linkRun)
// A link to the valid run, named orchestrate itself: the run reached through a link of its own (GT5).
const linkValid = path.join(tmp, 'linkvalid/orchestrate')
fs.mkdirSync(path.dirname(linkValid), { recursive: true }); fs.symlinkSync(run, linkValid)
// A checkout whose run folder is stored as Orchestrate, reached by its Records path.
const uc = path.join(tmp, 'uc'), ucRun = path.join(uc, '.doctrine/records/Orchestrate')
fs.mkdirSync(path.join(uc, '.git'), { recursive: true }); fs.mkdirSync(ucRun, { recursive: true })
put(path.join(uc, 'docs/PROJECT.md'), '# Project\n\nRecords: .doctrine/records\n')
// A copy of the hook beside a library that cannot load: both the dctr-lib.mjs and the dctr-writeguard.mjs it may import
// are syntax errors, so the copy cannot load its library whichever of the two it names.
const broken = path.join(tmp, 'broken/hooks')
fs.mkdirSync(broken, { recursive: true })
const hookSrc = path.join(HERE, 'dctr-guard.mjs')
fs.copyFileSync(hookSrc, path.join(broken, 'dctr-guard.mjs'))
const BROKEN_LIBS = ['dctr-lib.mjs', 'dctr-writeguard.mjs']
for (const f of BROKEN_LIBS) put(path.join(broken, f), 'export const guardAllowed = ;\n')
const viaLink = path.join(orch, 'link-records/orchestrate')

put(path.join(tmp, 'case-probe'))
const insensitive = fs.existsSync(path.join(tmp, 'CASE-PROBE'))
// The hook's environment: nothing of this session's own run, herdr reachable, a herdr pane named. The filter strips
// every DCTR_ variable and CLAUDE_PROJECT_DIR, so each case's env alone says whose session it is.
const BASE = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DCTR_|CLAUDE_PROJECT_DIR$|HERDR_)/.test(k)))
Object.assign(BASE, { PATH: `${bin}:${process.env.PATH}`, HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1', TMPDIR: tmp })
const ORCH = { DCTR_ROLE: 'orchestrator', DCTR_RUN: run, CLAUDE_PROJECT_DIR: orch }

// A preload that makes one fs operation throw EIO on any path containing a given string, the hook's real fs otherwise;
// `realpathSync.native` names the native realpath. With a third element it stalls that many ms instead, then runs it.
// A match starting with = names one path exactly. The op `print` makes a judgement print the match and exit 0.
// The op `exit` instead ends, with exit 3, any process run with the argument `judge`, the hook's own judgement, and
// `spawn` makes child_process.spawn behave as it does on EMFILE: a child with no stdio that emits 'error' on the next tick.
// A fourth element `true` confines the fault to a judgement, leaving the log child's reads alone. A third element that
// is a string acts in a judgement only, when the operation hits: `exit` ends it with 3, `kill` with SIGKILL, and
// `print:<text>` prints the text and exits 0, so a judgement can die or print garbage after it has handed on its line.
const inject = path.join(tmp, 'inject.mjs')
put(inject, "import fs from 'node:fs'\nconst [op, match, stall, only] = JSON.parse(process.env.GUARD_FAULT)\n" +
  "const [own, key] = op.includes('.') ? [fs[op.split('.')[0]], op.split('.')[1]] : [fs, op], orig = own[key]\n" +
  "const hit = (p) => match.startsWith('=') ? String(p) === match.slice(1) : String(p).includes(match)\n" +
  "const acts = typeof stall === 'string', scoped = !(only || acts) || process.argv.includes('judge')\n" +
  "const act = (s) => s === 'kill' ? process.kill(process.pid, 'SIGKILL') : s === 'exit' ? process.exit(3) : (fs.writeSync(1, s.slice(6)), process.exit(0))\n" +
  "own[key] = function (p, ...a) { if (scoped && hit(p)) { if (acts) act(stall); if (!stall) throw Object.assign(new Error(`EIO: injected, ${op} ${p}`), { code: 'EIO' }); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, stall) } return orig.call(this, p, ...a) }\n" +
  "if (key === 'realpathSync') own[key].native = orig.native\n" +
  "if (op === 'exit' && process.argv.includes('judge')) process.exit(3)\n" +
  "if (op === 'print' && process.argv.includes('judge')) { process.stdout.write(match, () => process.exit(0)); await new Promise(() => {}) }\n" +
  "if (op === 'spawn') { const cp = await import('node:child_process'), { EventEmitter } = await import('node:events'), { syncBuiltinESMExports } = await import('node:module')\n" +
  "  cp.default.spawn = () => { const c = Object.assign(new EventEmitter(), { stdin: null, stdout: null, stderr: null, kill: () => false }); process.nextTick(() => c.emit('error', Object.assign(new Error('spawn EMFILE (injected)'), { code: 'EMFILE' }))); return c }\n" +
  "  syncBuiltinESMExports() }\n" +
  "if (op === 'statSync' && !stall) { const ex = fs.existsSync; fs.existsSync = (p) => !String(p).includes(match) && ex(p) }\n")
// A preload that writes to stdout as macOS does to a pipe: past 64 KB the rest goes out asynchronously, so a process
// that exits before the write's callback loses it. On Linux a pipe write is synchronous and never cut short.
const asyncPipe = path.join(tmp, 'async-pipe.mjs')
put(asyncPipe, "const w = process.stdout.write.bind(process.stdout)\n" +
  "process.stdout.write = (c, e, cb) => { if (typeof e === 'function') [cb, e] = [e, undefined]\n" +
  "  const b = Buffer.from(c, e); if (b.length <= 65536) return w(b, cb)\n" +
  "  w(b.subarray(0, 65536)); setImmediate(() => w(b.subarray(65536), cb)); return false }\n")

// One node child, killed with SIGKILL past `limit` ms, its stdout and stderr read whole.
const runNode = (args, { input = '', env, cwd, limit = LIMIT } = {}) => new Promise((resolve) => {
  const ch = spawn('node', args, { env, cwd, timeout: limit, killSignal: 'SIGKILL' })
  let out = '', errText = ''
  ch.stdout.setEncoding('utf8').on('data', (b) => { out += b })
  ch.stderr.setEncoding('utf8').on('data', (b) => { errText += b })
  ch.stdin.on('error', () => {}).end(input)
  ch.on('close', (code, signal) => resolve({ status: code, signal, stdout: out, stderr: errText }))
})
const hookRun = async (env, stdin, { hook = hookSrc, cwd = orch, fault, pipe } = {}) => {
  const args = [...(fault ? ['--import', pathToFileURL(inject).href] : []), ...(pipe ? ['--import', pathToFileURL(asyncPipe).href] : []), hook]
  const r = await runNode(args, { input: typeof stdin === 'string' ? stdin : JSON.stringify(stdin), env: { ...BASE, ...env, ...(fault ? { GUARD_FAULT: JSON.stringify(fault) } : {}) }, cwd })
  let h = null, keys = null
  try { const o = JSON.parse(r.stdout); h = o.hookSpecificOutput; keys = Object.keys(o).join() } catch { /* no output */ }
  const deny = r.status === 0 && h?.hookEventName === 'PreToolUse' && h.permissionDecision === 'deny' && typeof h.permissionDecisionReason === 'string' &&
    keys === 'hookSpecificOutput'
  return { code: r.status, out: r.stdout, err: r.stderr, reason: deny ? h.permissionDecisionReason : null, verdict: deny ? 'deny' : r.status === 0 && r.stdout === '' ? 'allow' : 'other' }
}
const P = (tool, input, more = {}) => ({ hook_event_name: 'PreToolUse', session_id: 's1', transcript_path: '/dev/null', cwd: orch, tool_name: tool, tool_input: input, ...more })
const W = (fp, more) => P('Write', { file_path: fp, content: 'x\n' }, more)
const E = (fp, more) => P('Edit', { file_path: fp, old_string: 'a', new_string: 'b' }, more)
const N = (np, more) => P('NotebookEdit', { notebook_path: np, new_source: 'x' }, more)
const ME = (fp, more) => P('MultiEdit', { file_path: fp, edits: [{ old_string: 'a', new_string: 'b' }] }, more)
const SEAT = { agent_id: 'a1b2c3', agent_type: 'general-purpose' }
const SEATENV = { DCTR_ROLE: 'orchestrator', DCTR_RUN: run }
const LANE = { DCTR_ROLE: 'lane-a', DCTR_RUN: run, CLAUDE_PROJECT_DIR: orch }, MERGE = { DCTR_ROLE: 'merge', DCTR_RUN: run, CLAUDE_PROJECT_DIR: orch }
const logFile = path.join(run, 'guard.log')
const logLines = () => { try { return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean) } catch { return [] } }
const LINE = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z) (\S+) (.+)$/

// Each row: [name, env, payload, expected verdict, options]. The rows run at once, or one after another with `seq`.
const cases = async (rows, { seq = false } = {}) => {
  const go = ([name, env, pay, want, opt]) => hookRun(env, pay, opt).then((r) => ({ name, want, r }))
  if (!seq) return Promise.all(list(rows).map(go))
  const out = []
  for (const row of list(rows)) out.push(await go(row))
  return out
}
// Every case's verdict against its expected one, by name, the failing ones' output in the message.
const verdicts = (rs) => assert.deepEqual(rs.map((c) => [c.name, c.r.verdict]), rs.map((c) => [c.name, c.want]),
  rs.filter((c) => c.r.verdict !== c.want).map((c) => `${c.name}: exit ${c.r.code} ${c.r.out.slice(0, 200)} ${c.r.err.slice(0, 300)}`).join(' || '))
// The runs whose exit codes 2q reads, the groups the old clause 2q named.
const ALL = []
const kept = (rs) => { ALL.push(...rs); return rs }
const linesFrom = (from) => logLines().slice(from).map((l) => l.replace(/^\S+ /, ''))

// ---------------------------------------------------------------- the hook end to end

test('2a: the orchestrator\'s Write of src/a.txt, relative and absolute, is refused with the PreToolUse deny shape (E15-D19)', async () => {
  verdicts(kept(await cases([['Write src/a.txt', ORCH, W('src/a.txt'), 'deny'], ['Write absolute src/a.txt', ORCH, W(path.join(orch, 'src/a.txt')), 'deny']])))
})

test('2b: the orchestrator\'s Edit of src/a.txt is refused (E15-D20)', async () => {
  verdicts(kept(await cases([['Edit src/a.txt', ORCH, E('src/a.txt'), 'deny']])))
})

test('2c: the orchestrator\'s Bash printf redirect, Bash dctr-lane, MCP write_file, MCP read_thing and a tool named toString are each allowed (E15-D21)', async () => {
  verdicts(kept(await cases([
    ['Bash printf redirect', ORCH, P('Bash', { command: 'printf x > src/a.txt' }), 'allow'],
    ['Bash dctr-lane', ORCH, P('Bash', { command: `node ${path.resolve(HERE, '..')}/hooks/dctr-lane.mjs create a . HEAD docs/handoffs/a.md` }), 'allow'],
    ['MCP write_file', ORCH, P(MCP_WRITE, { path: path.join(orch, 'src/a.txt'), content: 'x' }), 'allow'],
    ['MCP read_thing', ORCH, P(MCP_READ, {}), 'allow'],
    ['a tool named like an Object property', ORCH, P('toString', { file_path: 'src/a.txt' }), 'allow'],
  ])))
})

const ALLOWED_PATHS = [record, path.join(records, 'x.md'), path.join(run, 'inbox/m.md'), path.join(run, 'held/lane-a/m.md'),
  path.join(run, 'waiting-questions.md'), path.join(run, 'limits.log'), path.join(run, 'events.log'), path.join(orch, 'docs/PROJECT.md'),
  path.join(orch, 'docs/epics/E2.md'), path.join(orch, 'SESSION_MEMORY.md'), path.join(orch, 'docs/handoffs/h2.md'),
  path.join(orch, '.doctrine/auto-cycle.stop'), 'docs/handoffs/rel.md', '.doctrine/auto-cycle-state.json']

test('2d: the orchestrator\'s Write and Edit at each ALLOWED_PATHS entry are allowed: the record, the Records path, the run\'s inbox, held folder, waiting-questions, limits file and events log, docs/PROJECT.md, docs/epics/, SESSION_MEMORY.md, docs/handoffs/ absolute and relative, and two .doctrine/auto-cycle files (E15-D22)', async () => {
  verdicts(kept(await cases(list(ALLOWED_PATHS).flatMap((p) => [[`Write ${p}`, ORCH, W(p), 'allow'], [`Edit ${p}`, ORCH, E(p), 'allow']]))))
})

test('2e: a Write or Edit of src/a.txt is allowed for a lane, the merge session, no DCTR_ROLE in the orchestrator\'s checkout, no DCTR_ROLE in a repo with no run, and (Write) an empty role (E15-D23)', async () => {
  verdicts(kept(await cases([
    ['lane Write', LANE, W('src/a.txt'), 'allow'], ['lane Edit', LANE, E('src/a.txt'), 'allow'],
    ['merge Write', MERGE, W('src/a.txt'), 'allow'], ['merge Edit', MERGE, E('src/a.txt'), 'allow'],
    ['no role in the orchestrator\'s checkout, Write', { CLAUDE_PROJECT_DIR: orch }, W('src/a.txt'), 'allow'],
    ['no role in the orchestrator\'s checkout, Edit', { CLAUDE_PROJECT_DIR: orch }, E('src/a.txt'), 'allow'],
    ['no role in a repo with no run, Write', { CLAUDE_PROJECT_DIR: plain }, W('src/a.txt', { cwd: plain }), 'allow', { cwd: plain }],
    ['no role in a repo with no run, Edit', { CLAUDE_PROJECT_DIR: plain }, E('src/a.txt', { cwd: plain }), 'allow', { cwd: plain }],
    ['an empty role, Write', { DCTR_ROLE: '', DCTR_RUN: run }, W('src/a.txt'), 'allow'],
  ])))
})

test('2f: one refused Write of src/a.txt is denied and appends exactly one guard.log line: an ISO 8601 UTC time ending Z within the call, Write, and the absolute path of src/a.txt (E15-D24, G3)', async () => {
  const before = logLines().length, t0 = Date.now()
  const one = await hookRun(ORCH, W('src/a.txt'))
  const t1 = Date.now(), added = logLines().slice(before)
  assert.equal(one.verdict, 'deny')
  assert.equal(added.length, 1, JSON.stringify(added))
  const m = LINE.exec(added[0] || '')
  assert.ok(m, added[0])
  const at = Date.parse(m[1])
  assert.ok(at >= Math.floor(t0 / 1000) * 1000, `${m[1]} before ${t0}`)
  assert.ok(at <= t1, `${m[1]} after ${t1}`)
  assert.equal(m[2], 'Write')
  assert.equal(m[3], path.join(orch, 'src/a.txt'))
})

test('2g: the orchestrator\'s allowed Write of docs/handoffs/h4.md and a lane\'s Write of src/a.txt append nothing to guard.log', async () => {
  const before = logLines().length
  await Promise.all([hookRun(ORCH, W(path.join(orch, 'docs/handoffs/h4.md'))), hookRun(LANE, W('src/a.txt'))])
  assert.equal(logLines().length, before)
  assert.deepEqual(logLines().slice(before), [])
})

test('2h: the orchestrator\'s Write of src/a.txt, made twice one after the other, is refused both times (G1)', async () => {
  const first = await hookRun(ORCH, W('src/a.txt')), second = await hookRun(ORCH, W('src/a.txt'))
  assert.deepEqual([first.verdict, second.verdict], ['deny', 'deny'])
})

test('2i: the orchestrator\'s NotebookEdit is judged by notebook_path: src/n.ipynb refused, a notebook under the Records path allowed (E15-D118, G6)', async () => {
  verdicts(kept(await cases([['NotebookEdit src/n.ipynb', ORCH, N('src/n.ipynb'), 'deny'], ['NotebookEdit under Records', ORCH, N(path.join(records, 'n.ipynb')), 'allow']])))
})

test('2j: a seat (agent_id) of the orchestrator\'s session is refused src/a.txt from the checkout and from its own worktree, refused its worktree\'s docs/handoffs with and without CLAUDE_PROJECT_DIR, and allowed the orchestrator\'s handoff with and without CLAUDE_PROJECT_DIR (E15-D119)', async () => {
  verdicts(kept(await cases([
    ['seat Write src/a.txt', ORCH, W('src/a.txt', SEAT), 'deny'],
    ['seat in its own worktree, Write src/a.txt', ORCH, W('src/a.txt', { ...SEAT, cwd: seatwt }), 'deny', { cwd: seatwt }],
    ['seat in its own worktree, Write its worktree\'s docs/handoffs', ORCH, W('docs/handoffs/h.md', { ...SEAT, cwd: seatwt }), 'deny', { cwd: seatwt }],
    ['seat in its own worktree, Write the orchestrator\'s handoff', ORCH, W(path.join(orch, 'docs/handoffs/h5.md'), { ...SEAT, cwd: seatwt }), 'allow', { cwd: seatwt }],
    ['seat in its own worktree with no CLAUDE_PROJECT_DIR, Write its worktree\'s docs/handoffs', SEATENV, W('docs/handoffs/h.md', { ...SEAT, cwd: seatwt }), 'deny', { cwd: seatwt }],
    ['seat in its own worktree with no CLAUDE_PROJECT_DIR, Write the orchestrator\'s handoff', SEATENV, W(path.join(orch, 'docs/handoffs/h5.md'), { ...SEAT, cwd: seatwt }), 'allow', { cwd: seatwt }],
  ])))
})

test('2k: .. out of docs/handoffs refused, .. staying in allowed, a link to a folder outside refused, out/../a.txt allowed and deep/../../../src/a.txt refused as text, deep/x.md allowed through its link, a dangling link to a file outside refused, a link into Records allowed (GP1)', async () => {
  verdicts(kept(await cases([
    ['.. out of docs/handoffs', ORCH, W('docs/handoffs/../../src/a.txt'), 'deny'],
    ['.. staying in docs/handoffs', ORCH, W('docs/handoffs/../handoffs/h3.md'), 'allow'],
    ['through a link under docs/handoffs to a folder outside', ORCH, W('docs/handoffs/out/x.txt'), 'deny'],
    ['.. after a link, judged as text: docs/handoffs/out/../a.txt is docs/handoffs/a.txt, where Claude Code writes it', ORCH, W('docs/handoffs/out/../a.txt'), 'allow'],
    ['.. after a link, judged as text: deep/../../../src/a.txt is src/a.txt, though the kernel reading stays in docs/handoffs', ORCH, W('docs/handoffs/deep/../../../src/a.txt'), 'deny'],
    ['a link followed after the text is normalized: deep/x.md lies in docs/handoffs/d1/d2/d3', ORCH, W('docs/handoffs/deep/x.md'), 'allow'],
    ['a dangling link under docs/handoffs to a file outside', ORCH, E(path.join(orch, 'docs/handoffs/dangling')), 'deny'],
    ['a link into the Records path', ORCH, W('link-records/x.md'), 'allow'],
  ])))
})

test('2l: in the orchestrator\'s session each error refuses: a library that cannot load, no DCTR_RUN in a repo with no run, DCTR_RUN missing or not named orchestrate, stdin not JSON, a Write with no or a non-string file_path, a NotebookEdit with file_path only, a MultiEdit with no file_path, no tool_input or no run (E15-D183); the same broken library allows for a lane and for no role (G1, G2)', async () => {
  const hook = path.join(broken, 'dctr-guard.mjs')
  verdicts(kept(await cases([
    ['the library cannot load, orchestrator', ORCH, W(path.join(orch, 'docs/handoffs/h6.md')), 'deny', { hook }],
    ['the library cannot load, a lane', LANE, W('src/a.txt'), 'allow', { hook }],
    ['the library cannot load, no role', { CLAUDE_PROJECT_DIR: orch }, W('src/a.txt'), 'allow', { hook }],
    ['no DCTR_RUN and the repo has no run', { DCTR_ROLE: 'orchestrator', CLAUDE_PROJECT_DIR: plain }, W('docs/handoffs/h.md', { cwd: plain }), 'deny', { cwd: plain }],
    ['DCTR_RUN names a folder that does not exist', { ...ORCH, DCTR_RUN: path.join(orch, '.doctrine/gone/orchestrate') }, W(path.join(orch, 'docs/handoffs/h7.md')), 'deny'],
    ['DCTR_RUN names a folder not called orchestrate', { ...ORCH, DCTR_RUN: records }, W(path.join(orch, '.doctrine/x.md')), 'deny'],
    ['stdin is not JSON', ORCH, '{', 'deny'],
    ['a Write with no file_path', ORCH, P('Write', { content: 'x' }), 'deny'],
    ['a Write whose file_path is not a string', ORCH, P('Write', { file_path: 7, content: 'x' }), 'deny'],
    ['a NotebookEdit carrying file_path only', ORCH, P('NotebookEdit', { file_path: path.join(records, 'n.ipynb') }), 'deny'],
    ['a MultiEdit with no file_path', ORCH, P('MultiEdit', { edits: [] }), 'deny'],
    ['a MultiEdit with no tool_input', ORCH, { ...P('MultiEdit', {}), tool_input: undefined }, 'deny'],
    ['a MultiEdit with no DCTR_RUN in a repo with no run', { DCTR_ROLE: 'orchestrator', CLAUDE_PROJECT_DIR: plain }, ME('src/a.txt', { cwd: plain }), 'deny', { cwd: plain }],
  ])))
})

test('2m: with DCTR_RUN unset, the orchestrator\'s run resolved from its repo: Write src/a.txt refused, Write docs/handoffs/h8.md allowed', async () => {
  verdicts(kept(await cases([['no DCTR_RUN, the run resolved from the session\'s repo, Write src/a.txt', { DCTR_ROLE: 'orchestrator', CLAUDE_PROJECT_DIR: orch }, W('src/a.txt'), 'deny'],
    ['no DCTR_RUN, the run resolved from the session\'s repo, Write a handoff', { DCTR_ROLE: 'orchestrator', CLAUDE_PROJECT_DIR: orch }, W('docs/handoffs/h8.md'), 'allow']])))
})

test('2n: the orchestrator\'s MultiEdit of src/a.txt refused and of docs/handoffs/h.md allowed, and guard.log gains one line: a time within the calls, MultiEdit, the absolute path of src/a.txt (E15-D223, D224, D225, XS-12)', async () => {
  const before = logLines().length, t0 = Date.now()
  const rs = kept(await cases([['MultiEdit src/a.txt', ORCH, ME('src/a.txt'), 'deny'], ['MultiEdit docs/handoffs/h.md', ORCH, ME('docs/handoffs/h.md'), 'allow']]))
  const t1 = Date.now(), added = logLines().slice(before)
  verdicts(rs)
  assert.equal(added.length, 1, JSON.stringify(added))
  const m = LINE.exec(added[0] || '')
  assert.ok(m, added[0])
  assert.ok(Date.parse(m[1]) >= Math.floor(t0 / 1000) * 1000, `${m[1]} before ${t0}`)
  assert.ok(Date.parse(m[1]) <= t1, `${m[1]} after ${t1}`)
  assert.equal(m[2], 'MultiEdit')
  assert.equal(m[3], path.join(orch, 'src/a.txt'))
})

test('2o: refused Writes of docs/handoffs/deep/../../../src/a.txt, of no file_path and of the absolute docs/handoffs/out/x.txt, one after the other, log in order the first and third paths absolute and not normalized, and nothing for the second (E15-D24, D192)', async () => {
  const before = logLines().length
  const rs = kept(await cases([['.. after a link', ORCH, W('docs/handoffs/deep/../../../src/a.txt'), 'deny'], ['a Write with no file_path', ORCH, P('Write', { content: 'x' }), 'deny'],
    ['through a folder link', ORCH, W(path.join(orch, 'docs/handoffs/out/x.txt')), 'deny']], { seq: true }))
  verdicts(rs)
  assert.deepEqual(linesFrom(before), [`Write ${orch}/docs/handoffs/deep/../../../src/a.txt`, `Write ${orch}/docs/handoffs/out/x.txt`])
})

// Set by 2p, read by 3f: whether an append to guard.log made a folder threw.
let appendThrows

test('2p: with guard.log a folder, the orchestrator\'s Write and MultiEdit of src/a.txt are refused, exit 0 with a deny (E15-D188)', async () => {
  fs.renameSync(logFile, `${logFile}.kept`); fs.mkdirSync(logFile)
  try {
    const rs = kept(await cases([['Write src/a.txt with guard.log unwritable', ORCH, W('src/a.txt'), 'deny'], ['MultiEdit src/a.txt with guard.log unwritable', ORCH, ME('src/a.txt'), 'deny']]))
    appendThrows = false
    try { fs.appendFileSync(logFile, 'x\n') } catch { appendThrows = true }
    verdicts(rs)
  } finally { fs.rmdirSync(logFile); fs.renameSync(`${logFile}.kept`, logFile) }
})

test('2s: a write is refused under EIO on lstat or readlink of a dangling link, on the kickoff read, on the stat finding the record or the checkout above the run, on the .git of the session\'s nested repo (GR1), and for a NUL byte in the path; the preload naming nothing the guard reads allows (E15-D183, G1)', async () => {
  verdicts(kept(await cases([
    ['EIO on lstat of a dangling link under docs/handoffs', ORCH, W('docs/handoffs/dangling'), 'deny', { fault: ['lstatSync', 'docs/handoffs/dangling'] }],
    ['EIO on readlink of a dangling link under docs/handoffs', ORCH, W('docs/handoffs/dangling'), 'deny', { fault: ['readlinkSync', 'docs/handoffs/dangling'] }],
    ['EIO on the kickoff read of the memory file', ORCH, W('docs/handoffs/h9.md'), 'deny', { fault: ['readFileSync', 'SESSION_MEMORY.md'] }],
    ['EIO on the stat that finds the record', ORCH, W('docs/handoffs/h9.md'), 'deny', { fault: ['statSync', 'docs/epics/E1.md'] }],
    ['EIO on the stat that finds the checkout above the run', ORCH, W('docs/handoffs/h9.md'), 'deny', { fault: ['statSync', '.doctrine/records/.git'] }],
    ['a NUL byte in a path under docs/handoffs', ORCH, W('docs/handoffs/a\u0000b.md'), 'deny'],
    ['EIO on the .git of a nested repo, the run unresolved, never an outer repo\'s', { DCTR_ROLE: 'orchestrator', CLAUDE_PROJECT_DIR: inner }, W(path.join(orch, 'docs/handoffs/h9.md'), { cwd: inner }), 'deny', { cwd: inner, fault: ['statSync', 'inner/.git'] }],
    ['the preload naming nothing the guard reads', ORCH, W('docs/handoffs/h9.md'), 'allow', { fault: ['lstatSync', 'no-such-component'] }],
  ])))
})

test('2u: under EIO on the kickoff read a Write of src/a.txt, and under EIO on the record\'s stat an Edit of docs/handoffs/h11.md, one after the other, are refused and log one line each, in order, naming tool and path (E15-D24, GR3)', async () => {
  const before = logLines().length
  const rs = kept(await cases([['EIO on the kickoff read, Write src/a.txt', ORCH, W('src/a.txt'), 'deny', { fault: ['readFileSync', 'SESSION_MEMORY.md'] }],
    ['EIO on the stat that finds the record, Edit docs/handoffs/h11.md', ORCH, E('docs/handoffs/h11.md'), 'deny', { fault: ['statSync', 'docs/epics/E1.md'] }]], { seq: true }))
  verdicts(rs)
  assert.deepEqual(linesFrom(before), [`Write ${orch}/src/a.txt`, `Edit ${orch}/docs/handoffs/h11.md`])
})

test('2v: with the record\'s state line Open, Blocked, Exited and Shipped in turn, a Write and an Edit of the record in the sibling repo are allowed and a Write of its neighbour E9.md refused (GR4)', async () => {
  const recordText = fs.readFileSync(record, 'utf8')
  const rs = []
  try {
    for (const s of ['Open', 'Blocked', 'Exited', 'Shipped']) {
      fs.writeFileSync(record, recordText.replace('- State: Open', `- State: ${s}`))
      rs.push(...await cases([[`${s}: Write the record`, ORCH, W(record), 'allow'], [`${s}: Edit the record`, ORCH, E(record), 'allow'],
        [`${s}: Write a neighbouring epic`, ORCH, W(path.join(proj, 'docs/epics/E9.md')), 'deny']]))
    }
  } finally { fs.writeFileSync(record, recordText) }
  verdicts(kept(rs))
})

// A case-insensitive volume, emulated on the real fixture on any host: each component matched by name in either case,
// as the volume spells it. guardContext canonicalizes the allowed names by it as guardReal does the target (GR2).
const foldReal = (p) => p.split('/').filter(Boolean).reduce((d, c) => {
  const hit = fs.readdirSync(d).find((n) => n.toLowerCase() === c.toLowerCase())
  if (hit === undefined) throw err('ENOENT')
  return fs.realpathSync.native(path.join(d, hit))
}, '/')

test('2w: on the injected case-insensitive realpath, guardContext of lc with guardReal allows DOCS/PROJECT.md, SESSION_MEMORY.md and Docs/Handoffs/h.md and refuses DOCS/PROJECT.md.bak and src/a.txt (GR2)', () => {
  const FOLD = { realpath: foldReal }
  const want = { 'DOCS/PROJECT.md': true, 'SESSION_MEMORY.md': true, 'Docs/Handoffs/h.md': true, 'DOCS/PROJECT.md.bak': false, 'src/a.txt': false }
  const ctx = guardContext({ DCTR_ROLE: 'orchestrator', DCTR_RUN: lcRun }, lc, FOLD)
  assert.deepEqual(Object.fromEntries(Object.keys(want).map((p) => [p, guardAllowed(guardReal(p, lc, FOLD), ctx)])), want)
})

// Two volumes emulated on the real fixture on any host, lstat, readlink and realpath alike: one looking each component
// up in either case, one exactly. Each spells what it finds as it is stored.
const volume = (fold) => {
  const find = (d, c) => { const hit = fs.readdirSync(d).find((n) => fold ? n.toLowerCase() === c.toLowerCase() : n === c); if (hit === undefined) throw err('ENOENT'); return path.join(d, hit) }
  const realpath = (p) => p.split('/').filter(Boolean).reduce((d, c) => fs.realpathSync.native(find(d, c)), '/')
  const entry = (p) => p === '/' ? '/' : find(realpath(path.dirname(p)), path.basename(p))
  return { realpath, lstat: (p) => fs.lstatSync(entry(p)), readlink: (p) => fs.readlinkSync(entry(p)) }
}
const IVOL = volume(true), SVOL = volume(false)
const judge = (env, dir, io, asked) => {
  try { const ctx = guardContext(env, dir, io); return Object.fromEntries(asked.map((p) => [p, guardAllowed(guardReal(p, dir, io), ctx)])) } catch (e) { return `throws ${e.message}` }
}

test('2x: on the emulated case-insensitive volume lc allows .Doctrine/Records/x.md, Docs/Epics/E2.md and docs/epics/E2.md with no docs/epics yet, both auto-cycle spellings, and a run stored or asked as Orchestrate; on the case-sensitive one lc allows only docs/epics/E2.md and .doctrine/auto-cycle.json and a run stored as Orchestrate throws; neither allows Docs/Epics, Docs/EpicsX/a.md or SRC/a.txt (GS3b)', () => {
  const LCENV = { DCTR_ROLE: 'orchestrator', DCTR_RUN: lcRun }, UCENV = { DCTR_ROLE: 'orchestrator' }
  const LCASK = ['.Doctrine/Records/x.md', 'Docs/Epics/E2.md', 'docs/epics/E2.md', '.Doctrine/Auto-Cycle.json', '.doctrine/auto-cycle.json', 'Docs/Epics', 'Docs/EpicsX/a.md', 'SRC/a.txt']
  const got = {
    'case-insensitive, lc': judge(LCENV, lc, IVOL, LCASK),
    'case-insensitive, run stored Orchestrate': judge(UCENV, uc, IVOL, ['docs/handoffs/h.md', 'src/a.txt']),
    'case-insensitive, DCTR_RUN asked ORCHESTRATE': judge({ ...LCENV, DCTR_RUN: path.join(lc, '.doctrine/records/ORCHESTRATE') }, lc, IVOL, ['docs/handoffs/h.md']),
    'case-sensitive, lc': judge(LCENV, lc, SVOL, LCASK),
    'case-sensitive, run stored Orchestrate': judge({ ...UCENV, DCTR_RUN: ucRun }, uc, SVOL, ['docs/handoffs/h.md']),
  }
  assert.deepEqual(got, {
    'case-insensitive, lc': { '.Doctrine/Records/x.md': true, 'Docs/Epics/E2.md': true, 'docs/epics/E2.md': true, '.Doctrine/Auto-Cycle.json': true, '.doctrine/auto-cycle.json': true, 'Docs/Epics': false, 'Docs/EpicsX/a.md': false, 'SRC/a.txt': false },
    'case-insensitive, run stored Orchestrate': { 'docs/handoffs/h.md': true, 'src/a.txt': false },
    'case-insensitive, DCTR_RUN asked ORCHESTRATE': { 'docs/handoffs/h.md': true },
    'case-sensitive, lc': { '.Doctrine/Records/x.md': false, 'Docs/Epics/E2.md': false, 'docs/epics/E2.md': true, '.Doctrine/Auto-Cycle.json': false, '.doctrine/auto-cycle.json': true, 'Docs/Epics': false, 'Docs/EpicsX/a.md': false, 'SRC/a.txt': false },
    'case-sensitive, run stored Orchestrate': `throws the run ${ucRun} is not a folder named orchestrate`,
  })
})

test('2y: under EIO on the stat of the run a Write of src/a.txt and an Edit of docs/handoffs/h12.md, one after the other, are refused and log one line each, in order, naming tool and path (E15-D24, GS3a)', async () => {
  const before = logLines().length
  const rs = kept(await cases([['EIO on the stat of the run, Write src/a.txt', ORCH, W('src/a.txt'), 'deny', { fault: ['statSync', 'records/orchestrate'] }],
    ['EIO on the stat of the run, Edit docs/handoffs/h12.md', ORCH, E('docs/handoffs/h12.md'), 'deny', { fault: ['statSync', 'records/orchestrate'] }]], { seq: true }))
  verdicts(rs)
  assert.deepEqual(linesFrom(before), [`Write ${orch}/src/a.txt`, `Edit ${orch}/docs/handoffs/h12.md`])
})

test('2z: with DCTR_RUN naming the folder misnamed, Records itself, or a link called orchestrate to misnamed, a Write is refused and no guard.log appears in misnamed, Records or the link\'s folder (N3)', async () => {
  const noLogRows = [['DCTR_RUN naming a folder called misnamed', misnamed, W('src/a.txt')],
    ['DCTR_RUN naming Records itself', records, W(path.join(orch, '.doctrine/x.md'))],
    ['DCTR_RUN naming a link called orchestrate to the misnamed folder', linkRun, W('src/a.txt')]]
  verdicts(kept(await cases(noLogRows.map(([name, r, pay]) => [name, { ...ORCH, DCTR_RUN: r }, pay, 'deny']))))
  assert.deepEqual([misnamed, records, path.dirname(linkRun)].map((d) => path.join(d, 'guard.log')).filter((f) => fs.existsSync(f)), [])
})

const linesIn = (r) => { try { return fs.readFileSync(path.join(r, 'guard.log'), 'utf8').split('\n').filter(Boolean).length } catch { return 0 } }
const logRunOf = (io) => { try { return guardContext({ DCTR_ROLE: 'orchestrator', DCTR_RUN: ucRun }, uc, io).run } catch (e) { return e.run } }
const parentEio = (vol) => ({ ...vol, lstat: (p) => { if (p === path.dirname(ucRun)) throw err('EIO'); return vol.lstat(p) } })

test('2za: EIO on the stat, lstat or realpath of the run, a readlink on the way to it, the kickoff read, the record\'s and the .git\'s presence tests, the append, and the lstat of the parent of a run stored as Orchestrate each refuse a Write with one guard.log line where it can be appended (none for the append, and for the uc run none where the volume is case-sensitive); misnamed, and the link to it with its lstat or realpath faulted, refuse with no guard.log; guardContext\'s run for uc is ucRun on the case-insensitive volume and null on the case-sensitive one, its parent\'s lstat faulted or not (E15-D24, N3, GQ1, GT3)', async () => {
  // [what, op, match, run, lines expected]
  const FAULTED = [['stat of the run', 'statSync', 'records/orchestrate'], ['lstat of the run', 'lstatSync', 'records/orchestrate'],
    ['realpath of the run', 'realpathSync.native', 'records/orchestrate'], ['readlink of a link on the way to the run', 'readlinkSync', 'link-records', viaLink],
    ['readFile of the kickoff', 'readFileSync', 'SESSION_MEMORY.md'], ['presence test of the record', 'statSync', 'docs/epics/E1.md'],
    ['presence test of the checkout\'s .git', 'statSync', '.doctrine/records/.git'], ['append to guard.log', 'appendFileSync', 'guard.log', run, 0],
    // The case read of a run stored as Orchestrate: one line where this volume ignores case, and none where the name is another folder's.
    ['lstat of the run\'s parent, a run stored as Orchestrate', 'lstatSync', '=' + path.dirname(ucRun), ucRun, insensitive ? 1 : 0]]
  const table = []
  // One after the other: each row counts the lines its run's guard.log gains.
  for (const [what, op, match, r = run, want = 1] of FAULTED) {
    const before = linesIn(r), c = await hookRun({ ...ORCH, DCTR_RUN: r }, W('src/a.txt'), { fault: [op, match] })
    table.push({ what, verdict: c.verdict, lines: linesIn(r) - before, want })
  }
  assert.deepEqual(table.map(({ what, verdict, lines }) => ({ what, verdict, lines })), table.map(({ what, want }) => ({ what, verdict: 'deny', lines: want })))
  const misCtl = await Promise.all([['misnamed', misnamed, ['lstatSync', 'no-such-component']], ['link named orchestrate, its lstat faulted', linkRun, ['lstatSync', 'linkrun/orchestrate']],
    ['link named orchestrate, its realpath faulted', linkRun, ['realpathSync.native', 'linkrun/orchestrate']]]
    .map(async ([what, r, fault]) => ({ what, verdict: (await hookRun({ ...ORCH, DCTR_RUN: r }, W('src/a.txt'), { fault })).verdict })))
  assert.deepEqual(misCtl.map((c) => c.verdict), ['deny', 'deny', 'deny'], JSON.stringify(misCtl))
  assert.deepEqual([misnamed, path.dirname(linkRun)].map((d) => path.join(d, 'guard.log')).filter((f) => fs.existsSync(f)), [])
  assert.deepEqual({ insensitive: logRunOf(IVOL), sensitive: logRunOf(SVOL), 'insensitive, its parent\'s lstat faulted': logRunOf(parentEio(IVOL)), 'sensitive, its parent\'s lstat faulted': logRunOf(parentEio(SVOL)) },
    { insensitive: ucRun, sensitive: null, 'insensitive, its parent\'s lstat faulted': ucRun, 'sensitive, its parent\'s lstat faulted': null })
})

// A run of the hook under a preload fault that stalls, killed with SIGKILL past 15 s: the time to its end and whether it
// denied, exit 0.
const timed = async (fault, file = 'src/a.txt', env = {}) => {
  const t0 = Date.now()
  const r = await runNode(['--import', pathToFileURL(inject).href, hookSrc], { input: JSON.stringify(W(file)), env: { ...BASE, ...ORCH, ...env, GUARD_FAULT: JSON.stringify(fault) }, cwd: orch, limit: 15000 })
  let h = null
  try { h = JSON.parse(r.stdout).hookSpecificOutput } catch { /* no output */ }
  return { fault: fault.slice(0, 2), ms: Date.now() - t0, code: r.status, deny: r.status === 0 && h?.permissionDecision === 'deny' }
}
const hostMs = 1000 * (hj.hooks.PreToolUse.find((g) => g.hooks.some((x) => /dctr-guard\.mjs/.test(x.command)))?.hooks[0].timeout ?? 0)
const lineOf = (f, from) => logLines().slice(from).filter((l) => l.endsWith(` Write ${orch}/${f}`)).length
// The stalled runs of 2zb, 2zc and 2ze, run once, as the old selftest ran them: the stat, append and kickoff stalls
// together, their guard.log lines counted when they end, then the lstat and realpath stalls together, counted from
// their own start. Each line is found by its own file name.
let stallRuns = null
const stalled = () => stallRuns ??= (async () => {
  const before = logLines().length
  const [stat, append, kickoff] = await Promise.all([
    timed(['statSync', 'records/orchestrate', 20000], 'src/stall-stat.txt'), timed(['appendFileSync', 'guard.log', 20000], 'src/stall-append.txt'),
    timed(['readFileSync', 'SESSION_MEMORY.md', 20000], 'src/stall-kickoff.txt')])
  const lines = { stat: lineOf('src/stall-stat.txt', before), append: lineOf('src/stall-append.txt', before), kickoff: lineOf('src/stall-kickoff.txt', before) }
  const runBefore = logLines().length
  const [lstat, realpath] = await Promise.all([
    timed(['lstatSync', 'records/orchestrate', 20000, true], 'src/stall-lstat.txt'),
    timed(['realpathSync.native', 'linkvalid/orchestrate', 20000, true], 'src/stall-realpath.txt', { DCTR_RUN: linkValid })])
  Object.assign(lines, { lstat: lineOf('src/stall-lstat.txt', runBefore), realpath: lineOf('src/stall-realpath.txt', runBefore) })
  return { lines, stat, append, kickoff, lstat, realpath }
})()

test('2zb: a stat of the run, the kickoff read and an append to guard.log, each stalled 20 s, end in a deny with at least 5 s to spare before the guard\'s hooks.json timeout; a judgement that dies (exit 3) refuses a write it would allow, and so does a spawn that fails as on EMFILE, exit 0 with the deny (GS-1(a), GQ2, GB1)', async () => {
  // The stall groups' guard.log lines are counted before these two calls start, as the old selftest counted them.
  const s = await stalled()
  const [dies, emfile] = await Promise.all([hookRun(ORCH, W('docs/handoffs/h13.md'), { fault: ['exit', ''] }), hookRun(ORCH, W('docs/handoffs/h14.md'), { fault: ['spawn', ''] })])
  assert.ok(hostMs > 0, 'no hooks.json timeout for the guard')
  for (const k of ['stat', 'kickoff', 'append']) {
    assert.ok(s[k].deny, `${k}: ${JSON.stringify(s[k])}`)
    assert.ok(s[k].ms + 5000 <= hostMs, `${k}: ${s[k].ms} ms against host timeout ${hostMs} ms`)
  }
  assert.equal(dies.verdict, 'deny', `${dies.out.slice(0, 200)}`)
  assert.equal(emfile.verdict, 'deny', `exit ${emfile.code} ${emfile.err.slice(0, 300)}`)
  assert.equal(emfile.code, 0)
})

test('2zc: of the runs stalled 20 s, the stat of the run and the kickoff read each append one guard.log line naming its file, and the stalled append none (E15-D24, GT2)', async () => {
  const s = await stalled()
  assert.deepEqual({ stat: s.lines.stat, append: s.lines.append, kickoff: s.lines.kickoff }, { stat: 1, append: 0, kickoff: 1 })
})

// A path of over 64 KB that is src/a.txt by its text.
const longAsked = 'src/' + 'x/../'.repeat(14000) + 'a.txt'

test('2zd: a refused Write of a path over 64 KB prints the whole deny, which parses, plain and with pipes written as on macOS, the same bytes, and logs one line holding the path as given; a judgement that prints a truncated deny, an allow or other text refuses a write it would allow (E15-D24, GS-1(a), GT1)', async () => {
  const before = logLines().length, long = await hookRun(ORCH, W(longAsked))
  const longLines = logLines().slice(before)
  // The same refusal with every process writing to its pipe as macOS does, so the deny is cut short on any host unless
  // each writer waits for its write to finish before it exits.
  const [longPipe, ...printed] = await Promise.all([hookRun(ORCH, W(longAsked), { pipe: true }),
    ...[['a truncated deny', '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"de'],
      ['an allow', '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow"}}'], ['text', 'ok']]
      .map(async ([what, text], i) => ({ what, verdict: (await hookRun(ORCH, W(`docs/handoffs/h-print${i}.md`), { fault: ['print', text] })).verdict }))])
  assert.equal(long.verdict, 'deny', `exit ${long.code} ${long.out.length} bytes`)
  assert.ok(long.out.length > 65536, `${long.out.length} bytes`)
  assert.equal(longPipe.verdict, 'deny', `as on macOS ${longPipe.out.length} bytes`)
  assert.equal(longPipe.out, long.out)
  assert.equal(longLines.length, 1)
  assert.ok(longLines[0].endsWith(` Write ${orch}/${longAsked}`))
  assert.deepEqual(printed, [{ what: 'a truncated deny', verdict: 'deny' }, { what: 'an allow', verdict: 'deny' }, { what: 'text', verdict: 'deny' }])
})

test('2ze: the run\'s own lstat and the realpath of a link to the run, each stalled 20 s in the judgement alone, end in a deny with at least 5 s to spare before the guard\'s hooks.json timeout and one guard.log line each; a link named orchestrate to the valid run is refused with one line, its realpath EIO or not (E15-D24, GT4, GT5)', async () => {
  const s = await stalled()
  assert.ok(hostMs > 0, 'no hooks.json timeout for the guard')
  for (const k of ['lstat', 'realpath']) {
    assert.ok(s[k].deny, `${k}: ${JSON.stringify(s[k])}`)
    assert.ok(s[k].ms + 5000 <= hostMs, `${k}: ${s[k].ms} ms against host timeout ${hostMs} ms`)
  }
  assert.deepEqual({ lstat: s.lines.lstat, realpath: s.lines.realpath }, { lstat: 1, realpath: 1 })
  // One call at a time, each counted in its own window, as the old selftest ran them.
  const linkRows = []
  for (const [what, fault, f] of [['the link, nothing faulted', null, 'src/link-ok.txt'], ['the link, its realpath EIO', ['realpathSync.native', 'linkvalid/orchestrate'], 'src/link-eio.txt']]) {
    const before = logLines().length, c = await hookRun({ ...ORCH, DCTR_RUN: linkValid }, W(f), fault ? { fault } : {})
    linkRows.push({ what, verdict: c.verdict, lines: lineOf(f, before) })
  }
  assert.deepEqual(linkRows, [{ what: 'the link, nothing faulted', verdict: 'deny', lines: 1 }, { what: 'the link, its realpath EIO', verdict: 'deny', lines: 1 }])
})

test('2zf: a judgement that ends with exit 3, is killed with SIGKILL or prints ok, each on the kickoff read after it handed on its line, refuses a write it would allow and appends exactly one guard.log line (E15-D24, GT7)', async () => {
  // One call at a time, each counted in its own window, as the old selftest ran them.
  const postRows = []
  for (const [i, [what, a]] of [['exit 3', 'exit'], ['SIGKILL', 'kill'], ['garbage', 'print:ok']].entries()) {
    const f = `docs/handoffs/h-post${i}.md`, before = logLines().length, c = await hookRun(ORCH, W(f), { fault: ['readFileSync', 'SESSION_MEMORY.md', a] })
    postRows.push({ what, verdict: c.verdict, lines: lineOf(f, before) })
  }
  assert.deepEqual(postRows, [{ what: 'exit 3', verdict: 'deny', lines: 1 }, { what: 'SIGKILL', verdict: 'deny', lines: 1 }, { what: 'garbage', verdict: 'deny', lines: 1 }])
})

test('2t: on a case-insensitive temp volume, case aliases of allowed paths (DOCS/PROJECT.md, Docs/Handoffs/, session_memory.md, .DOCTRINE/records/) are allowed, lc\'s stored docs/project.md and session_memory.md asked in upper case allowed, Docs/Epics/E2.md and .DOCTRINE/AUTO-CYCLE with neither there yet allowed, a run stored as Orchestrate is the run, and a case alias outside them refused (E15-D22, GR2, GS3b)',
  { skip: !insensitive && 'the temp volume is case-sensitive, so a case alias names another file; 1g, 2w and 2x carry the canonical case on an injected volume' }, async () => {
    const LCE = { DCTR_ROLE: 'orchestrator', DCTR_RUN: lcRun, CLAUDE_PROJECT_DIR: lc }
    verdicts(kept(await cases([
      ['DOCS/PROJECT.md', ORCH, W('DOCS/PROJECT.md'), 'allow'], ['Docs/Handoffs/h10.md', ORCH, E('Docs/Handoffs/h10.md'), 'allow'],
      ['session_memory.md', ORCH, W('session_memory.md'), 'allow'], ['.DOCTRINE/records/x.md', ORCH, W('.DOCTRINE/records/x.md'), 'allow'],
      ['DOCS/HANDOFFS/../../SRC/a.txt', ORCH, W('DOCS/HANDOFFS/../../SRC/a.txt'), 'deny'], ['Docs/PROJECT.md.bak', ORCH, W('Docs/PROJECT.md.bak'), 'deny'],
      ['stored docs/project.md, asked DOCS/PROJECT.md', LCE, W('DOCS/PROJECT.md', { cwd: lc }), 'allow', { cwd: lc }],
      ['stored session_memory.md, asked SESSION_MEMORY.md', LCE, E('SESSION_MEMORY.md', { cwd: lc }), 'allow', { cwd: lc }],
      ['stored docs/project.md, asked DOCS/PROJECT.md.bak', LCE, W('DOCS/PROJECT.md.bak', { cwd: lc }), 'deny', { cwd: lc }],
      ['no docs/epics yet, asked Docs/Epics/E2.md', LCE, W('Docs/Epics/E2.md', { cwd: lc }), 'allow', { cwd: lc }],
      ['no auto-cycle file yet, asked .DOCTRINE/AUTO-CYCLE', LCE, W('.DOCTRINE/AUTO-CYCLE', { cwd: lc }), 'allow', { cwd: lc }],
      ['the run stored as Orchestrate, a handoff', { DCTR_ROLE: 'orchestrator', CLAUDE_PROJECT_DIR: uc }, W('docs/handoffs/h.md', { cwd: uc }), 'allow', { cwd: uc }],
      ['the run stored as Orchestrate, src/a.txt', { DCTR_ROLE: 'orchestrator', CLAUDE_PROJECT_DIR: uc }, W('src/a.txt', { cwd: uc }), 'deny', { cwd: uc }],
    ])))
  })

// Paths holding LF, ?, a backslash then n, and CR: four names that must log four ways.
const ESC = ['src/x\ny.txt', 'src/x?y.txt', 'src/x\\ny.txt', 'src/x\ry.txt']

test('2r: refused Writes of the ESC paths, holding LF, ?, a backslash then n and CR, one after the other, each log on one line in order with backslash as \\\\, LF as \\n and CR as \\r, four different lines (E15-D24)', async () => {
  const before = logLines().length
  const rs = kept(await cases(list(ESC).map((p) => [JSON.stringify(p), ORCH, W(p), 'deny']), { seq: true }))
  const added = logLines().slice(before).map((l) => l.replace(/^\S+ Write /, ''))
  verdicts(rs)
  assert.deepEqual(added, [`${orch}/src/x\\ny.txt`, `${orch}/src/x?y.txt`, `${orch}/src/x\\\\ny.txt`, `${orch}/src/x\\ry.txt`])
  assert.equal(new Set(added).size, ESC.length)
})

// The parent's reason for a refusal it makes because the judgement could not judge, with its cause.
const unjudgedBy = (why) => `doctrine guard: refused, since the guard could not judge this call in the orchestrator's session (${why}).`

test('2zg: a judgement that prints the deny shape with an extra top-level key, or with a numeric permissionDecisionReason, refuses a write it would allow with the unjudged reason naming the judgement printed no decision', async () => {
  const shape = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'judged' } }
  const printed = await Promise.all([['an extra top-level key', { ...shape, extra: 1 }],
    ['a numeric reason', { hookSpecificOutput: { ...shape.hookSpecificOutput, permissionDecisionReason: 7 } }]]
    .map(async ([what, o], i) => { const c = await hookRun(ORCH, W(`docs/handoffs/h-shape${i}.md`), { fault: ['print', JSON.stringify(o)] }); return { what, verdict: c.verdict, reason: c.reason } }))
  const want = { verdict: 'deny', reason: unjudgedBy('the judgement printed no decision') }
  assert.deepEqual(printed, [{ what: 'an extra top-level key', ...want }, { what: 'a numeric reason', ...want }])
})

test('2zh: the orchestrator\'s Write with file_path "" is refused with the unjudged reason naming the Write call carries no file_path, and appends no guard.log line', async () => {
  const before = logLines().length
  const c = await hookRun(ORCH, P('Write', { file_path: '', content: 'x' }))
  assert.equal(c.verdict, 'deny', `exit ${c.code} ${c.out.slice(0, 200)}`)
  assert.equal(c.reason, unjudgedBy('the Write call carries no file_path'))
  assert.deepEqual(logLines().slice(before), [])
})

test('2zi: with DCTR_RUN naming misnamed or a link called orchestrate to it (CLAUDE_PROJECT_DIR orch), and with no DCTR_RUN in plain (CLAUDE_PROJECT_DIR plain), a Write of src/a.txt is refused and no guard.log appears in orch, plain, misnamed or the link\'s folder', async () => {
  const rs = await cases([['DCTR_RUN naming misnamed', { ...ORCH, DCTR_RUN: misnamed }, W('src/a.txt'), 'deny'],
    ['DCTR_RUN naming a link called orchestrate to misnamed', { ...ORCH, DCTR_RUN: linkRun }, W('src/a.txt'), 'deny'],
    ['no DCTR_RUN in plain', { DCTR_ROLE: 'orchestrator', CLAUDE_PROJECT_DIR: plain }, W('src/a.txt', { cwd: plain }), 'deny', { cwd: plain }]])
  verdicts(rs)
  assert.deepEqual([orch, plain, misnamed, path.dirname(linkRun)].map((d) => path.join(d, 'guard.log')).filter((f) => fs.existsSync(f)), [])
})

test('2zj: spawned in the temp dir with payload cwd orch, the orchestrator\'s Write of src/cwd-payload.txt is refused and logs it under orch, and its Write of docs/handoffs/h-cwd.md is allowed', async () => {
  const before = logLines().length
  const refused = await hookRun(ORCH, W('src/cwd-payload.txt'), { cwd: tmp })
  assert.equal(refused.verdict, 'deny')
  assert.deepEqual(linesFrom(before), [`Write ${orch}/src/cwd-payload.txt`])
  assert.equal((await hookRun(ORCH, W('docs/handoffs/h-cwd.md'), { cwd: tmp })).verdict, 'allow')
})

test('2zk: with DCTR_RUN unset, CLAUDE_PROJECT_DIR orch and the hook spawned in the temp dir, the orchestrator\'s Write of src/dir-env.txt is refused and logs one line in orch\'s run, and its Write of docs/handoffs/h-dir.md is allowed', async () => {
  const env = { DCTR_ROLE: 'orchestrator', CLAUDE_PROJECT_DIR: orch }
  const before = logLines().length
  const refused = await hookRun(env, W('src/dir-env.txt'), { cwd: tmp })
  assert.equal(refused.verdict, 'deny')
  assert.deepEqual(linesFrom(before), [`Write ${orch}/src/dir-env.txt`])
  assert.equal((await hookRun(env, W('docs/handoffs/h-dir.md'), { cwd: tmp })).verdict, 'allow')
})

test('2q: every run of 2a-2e, 2i-2p, 2r-2v, 2y and 2z exited 0, and the tripwire herdr was called zero times', () => {
  assert.ok(ALL.length > 0, 'no run recorded')
  assert.deepEqual(ALL.filter((c) => c.r.code !== 0).map((c) => [c.name, c.r.code]), [])
  assert.equal(fs.existsSync(tripwire), false)
})

// ---------------------------------------------------------------- the fixtures carry it, without the guard

const under = (p, d) => p.startsWith(d + path.sep)
const srcA = path.join(orch, 'src/a.txt')
const node = (args, env, input) => spawnSync('node', args, { env, input, encoding: 'utf8', timeout: LIMIT, killSignal: 'SIGKILL' })
const preloadCode = (op, target) => node(['--import', pathToFileURL(inject).href, '-e',
  `import('node:fs').then(({ default: fs }) => { try { fs.${op}(${JSON.stringify(target)}) ; console.log('none') } catch (e) { console.log(e.code) } })`],
{ ...process.env, GUARD_FAULT: JSON.stringify([op, path.basename(target)]) }).stdout.trim()
const preloadRun = (fault, code, ...args) => node(['--import', pathToFileURL(inject).href, '--input-type=module', '-e', code, ...args],
  { ...process.env, GUARD_FAULT: JSON.stringify(fault) })
const lcode = (p) => `import fs from 'node:fs'; try { fs.lstatSync(${JSON.stringify(p)}); console.log('none') } catch (e) { console.log(e.code) }`

test('3a: without the guard: src/a.txt lies under none of Records, docs/epics and docs/handoffs and is none of the record, docs/PROJECT.md and SESSION_MEMORY.md, the record lies outside the checkout and ends with an Open state line, the kickoff names docs/handoffs/h.md and the handoff names the record', () => {
  assert.ok(![records, path.join(orch, 'docs/epics'), path.join(orch, 'docs/handoffs')].some((d) => under(srcA, d)))
  assert.ok(![record, path.join(orch, 'docs/PROJECT.md'), path.join(orch, 'SESSION_MEMORY.md')].includes(srcA))
  assert.ok(!under(record, orch))
  assert.match(fs.readFileSync(record, 'utf8'), /- State: Open\n$/)
  assert.ok(fs.readFileSync(path.join(orch, 'SESSION_MEMORY.md'), 'utf8').includes('handoff: docs/handoffs/h.md'))
  assert.ok(fs.readFileSync(path.join(orch, 'docs/handoffs/h.md'), 'utf8').includes('record: `proj/docs/epics/E1.md`'))
})

test('3b: without the guard: docs/handoffs/out resolves outside the checkout, out/.. resolves (libc realpath) to the temp dir, dangling is a link to outside/new.txt which does not exist, and link-records resolves to Records', () => {
  assert.ok(!under(fs.realpathSync(path.join(orch, 'docs/handoffs/out')), orch))
  assert.equal(fs.realpathSync.native(`${orch}/docs/handoffs/out/..`), tmp)
  assert.ok(fs.lstatSync(path.join(orch, 'docs/handoffs/dangling')).isSymbolicLink())
  const target = fs.readlinkSync(path.join(orch, 'docs/handoffs/dangling'))
  assert.equal(target, path.join(outside, 'new.txt'))
  assert.ok(!fs.existsSync(target))
  assert.equal(fs.realpathSync(path.join(orch, 'link-records')), records)
})

test('3c: without the guard: the broken copy\'s dctr-lib.mjs and dctr-writeguard.mjs each fail to load with a SyntaxError, and the copy is byte for byte the hook under test', async () => {
  for (const f of list(BROKEN_LIBS)) await assert.rejects(import(pathToFileURL(path.join(broken, f)).href), SyntaxError, f)
  assert.equal(fs.readFileSync(path.join(broken, 'dctr-guard.mjs'), 'utf8'), fs.readFileSync(hookSrc, 'utf8'))
})

test('3d: without the guard: seatwt lies outside the checkout with a .git file and a project file, plain has a .git and no project file, .doctrine/gone is missing, and Records is a folder not named orchestrate', () => {
  assert.ok(!under(seatwt, orch))
  assert.ok(fs.statSync(path.join(seatwt, '.git')).isFile())
  assert.ok(fs.existsSync(path.join(seatwt, 'docs/PROJECT.md')))
  assert.ok(fs.existsSync(path.join(plain, '.git')))
  assert.ok(!fs.existsSync(path.join(plain, 'docs/PROJECT.md')))
  assert.ok(!fs.existsSync(path.join(orch, '.doctrine/gone')))
  assert.notEqual(path.basename(records), 'orchestrate')
  assert.ok(fs.statSync(records).isDirectory())
})

test('3f: without the guard: in 2p an append to guard.log made a folder threw', () => {
  assert.equal(appendThrows, true, 'appendFileSync on the folder did not throw, or 2p did not run')
})

test('3g: without the guard: the preload makes lstat and readlink of the dangling link, readFileSync of the memory file and stat of the record and of Records/.git throw EIO, while unfaulted readlink reads the link, readFileSync the memory file and stat the record and orch/.git, and a NUL byte makes lstat throw a code other than ENOENT', () => {
  const proved = [['lstatSync', path.join(orch, 'docs/handoffs/dangling')], ['readlinkSync', path.join(orch, 'docs/handoffs/dangling')],
    ['readFileSync', path.join(orch, 'SESSION_MEMORY.md')], ['statSync', record], ['statSync', path.join(records, '.git')]].map(([op, t]) => [op, preloadCode(op, t)])
  assert.deepEqual(proved, [['lstatSync', 'EIO'], ['readlinkSync', 'EIO'], ['readFileSync', 'EIO'], ['statSync', 'EIO'], ['statSync', 'EIO']])
  assert.ok(fs.readlinkSync(path.join(orch, 'docs/handoffs/dangling')))
  assert.ok(fs.readFileSync(path.join(orch, 'SESSION_MEMORY.md'), 'utf8'))
  assert.ok(fs.statSync(record).isFile())
  assert.ok(fs.statSync(path.join(orch, '.git')).isDirectory())
  let nulCode = null
  try { fs.lstatSync(path.join(orch, 'docs/handoffs/a\u0000b.md')) } catch (e) { nulCode = e.code }
  assert.ok(nulCode, 'lstat of a NUL path did not throw')
  assert.notEqual(nulCode, 'ENOENT')
})

test('3o: without the guard: the preload makes the native realpath of the run and the append to guard.log throw EIO, its 1500 ms stall holds a stat for at least that, its exit op ends a process run with judge with 3 and one without with 0, its spawn op returns a child with null stdout that emits EMFILE, link-records/orchestrate resolves to the run, and linkrun/orchestrate is a link to a folder named misnamed', () => {
  assert.deepEqual([['realpathSync.native', run], ['appendFileSync', logFile]].map(([op, t]) => [op, preloadCode(op, t)]), [['realpathSync.native', 'EIO'], ['appendFileSync', 'EIO']])
  const t0 = Date.now()
  node(['--import', pathToFileURL(inject).href, '-e', `require('node:fs').statSync(${JSON.stringify(run)})`], { ...process.env, GUARD_FAULT: JSON.stringify(['statSync', 'records/orchestrate', 1500]) })
  const stallMs = Date.now() - t0
  assert.ok(stallMs >= 1500, `${stallMs} ms`)
  assert.deepEqual([['judge'], []].map((a) => node(['--import', pathToFileURL(inject).href, '-e', '', ...a], { ...process.env, GUARD_FAULT: JSON.stringify(['exit', '']) }).status), [3, 0])
  const spawnFault = node(['--import', pathToFileURL(inject).href, '--input-type=module', '-e',
    "import { spawn } from 'node:child_process'; const c = spawn(process.execPath, ['-e', '']); console.log(c.stdout === null); c.on('error', (e) => console.log(e.code))"],
  { ...process.env, GUARD_FAULT: JSON.stringify(['spawn', '']) }).stdout.trim().split('\n').join()
  assert.equal(spawnFault, 'true,EMFILE')
  assert.equal(fs.realpathSync.native(viaLink), run)
  assert.ok(fs.lstatSync(linkRun).isSymbolicLink())
  assert.equal(path.basename(fs.realpathSync.native(linkRun)), 'misnamed')
})

test('3p: without the guard: the exact-match preload makes lstat of the uc run\'s parent throw EIO and leaves the run\'s own lstat alone, its print op ends a judge with exit 0 printing ok alone and leaves a process without judge printing ran, its 1500 ms stall holds the kickoff read for at least that, and the long path is over 64 KB and is src/a.txt by its text', () => {
  assert.deepEqual([path.dirname(ucRun), ucRun].map((p) => preloadRun(['lstatSync', '=' + path.dirname(ucRun)], lcode(p)).stdout.trim()), ['EIO', 'none'])
  assert.deepEqual([['judge'], []].map((a) => { const r = preloadRun(['print', 'ok'], "console.log('ran')", ...a); return `${r.status}:${r.stdout}` }), ['0:ok', '0:ran\n'])
  const t0 = Date.now()
  preloadRun(['readFileSync', 'SESSION_MEMORY.md', 1500], `import fs from 'node:fs'; fs.readFileSync(${JSON.stringify(path.join(orch, 'SESSION_MEMORY.md'))})`)
  const readStall = Date.now() - t0
  assert.ok(readStall >= 1500, `${readStall} ms`)
  assert.ok(Buffer.byteLength(longAsked) > 65536)
  assert.equal(path.resolve(orch, longAsked), srcA)
})

test('3q: without the guard: the scoped 1500 ms stall holds a judge\'s lstat of the run for at least that and another process\'s for less, both reading it; the exit, kill and print:ok actions on the kickoff read end a judge with exit 3, SIGKILL, or exit 0 printing ok, and leave another process reading the file; linkvalid/orchestrate is a link whose realpath is the run, a folder named orchestrate, and the preload faults that realpath with EIO', () => {
  const scopedMs = [['judge'], []].map((a) => { const t0 = Date.now(); const r = preloadRun(['lstatSync', 'records/orchestrate', 1500, true], lcode(run), ...a); return [Date.now() - t0, r.stdout.trim()] })
  assert.ok(scopedMs[0][0] >= 1500, JSON.stringify(scopedMs))
  assert.ok(scopedMs[1][0] < 1500, JSON.stringify(scopedMs))
  assert.deepEqual(scopedMs.map(([, o]) => o), ['none', 'none'])
  const readMem = `import fs from 'node:fs'; fs.readFileSync(${JSON.stringify(path.join(orch, 'SESSION_MEMORY.md'))}); console.log('ran')`
  const acted = ['exit', 'kill', 'print:ok'].map((a) => [['judge'], []].map((x) => { const r = preloadRun(['readFileSync', 'SESSION_MEMORY.md', a], readMem, ...x); return `${r.status}/${r.signal}/${r.stdout.trim()}` }).join(' '))
  assert.deepEqual(acted, ['3/null/ 0/null/ran', 'null/SIGKILL/ 0/null/ran', '0/null/ok 0/null/ran'])
  assert.ok(fs.lstatSync(linkValid).isSymbolicLink())
  assert.equal(fs.realpathSync.native(linkValid), run)
  assert.ok(fs.statSync(run).isDirectory())
  assert.equal(path.basename(run), 'orchestrate')
  assert.equal(preloadCode('realpathSync.native', linkValid), 'EIO')
})

test('3j: without the guard: deep/../../.. resolves (libc realpath) to docs/handoffs while the text reading of deep/../../../src/a.txt is src/a.txt, and deep resolves to docs/handoffs/d1/d2/d3', () => {
  assert.equal(fs.realpathSync.native(`${orch}/docs/handoffs/deep/../../..`), path.join(orch, 'docs/handoffs'))
  assert.equal(path.resolve(orch, 'docs/handoffs/deep/../../../src/a.txt'), srcA)
  assert.equal(fs.realpathSync(path.join(orch, 'docs/handoffs/deep')), path.join(orch, 'docs/handoffs/d1/d2/d3'))
})

test('3k: without the guard: inner lies in the checkout with a .git and no project file, the run is a folder, and the preload makes inner/.git\'s stat throw EIO and existsSync read it absent', () => {
  assert.ok(under(inner, orch))
  assert.ok(fs.statSync(path.join(inner, '.git')).isDirectory())
  assert.ok(!fs.existsSync(path.join(inner, 'docs/PROJECT.md')))
  assert.ok(fs.statSync(run).isDirectory())
  const proof = node(['--import', pathToFileURL(inject).href, '-e',
    `import('node:fs').then(({ default: fs }) => { let s; try { fs.statSync(${JSON.stringify(path.join(inner, '.git'))}); s = 'none' } catch (e) { s = e.code } console.log(s, fs.existsSync(${JSON.stringify(path.join(inner, '.git'))})) })`],
  { ...process.env, GUARD_FAULT: JSON.stringify(['statSync', 'inner/.git']) }).stdout.trim()
  assert.equal(proof, 'EIO false')
})

test('3l: without the guard: the record lies outside the checkout and Records, holds - State: Open once, restoreState reads Open and Blocked as live and Exited and Shipped not, and E9.md is not the record', () => {
  const recordText = fs.readFileSync(record, 'utf8')
  assert.ok(!under(record, orch))
  assert.ok(!under(record, records))
  assert.equal(recordText.split('- State: Open').length, 2)
  const [open, blocked, exited, shipped] = ['Open', 'Blocked', 'Exited', 'Shipped'].map((s) => restoreState(s))
  assert.ok(Boolean(open), 'Open')
  assert.ok(Boolean(blocked), 'Blocked')
  assert.ok(!exited, 'Exited')
  assert.ok(!shipped, 'Shipped')
  assert.notEqual(path.join(proj, 'docs/epics/E9.md'), record)
})

test('3m: without the guard: lc stores docs/project.md, session_memory.md and docs/handoffs in lower case, no docs/PROJECT.md, and its run; foldReal spells DOCS/PROJECT.md as docs/project.md and throws ENOENT for src', () => {
  assert.deepEqual(['docs/project.md', 'session_memory.md', 'docs/handoffs'].map((n) => fs.readdirSync(path.join(lc, path.dirname(n))).includes(path.basename(n))), [true, true, true])
  assert.ok(!fs.readdirSync(path.join(lc, 'docs')).includes('PROJECT.md'))
  assert.ok(fs.statSync(lcRun).isDirectory())
  assert.equal(foldReal(path.join(lc, 'DOCS/PROJECT.md')), path.join(lc, 'docs/project.md'))
  assert.throws(() => foldReal(path.join(lc, 'src')), (e) => e.code === 'ENOENT')
})

test('3n: without the guard: uc stores its run as Orchestrate only, lc has no docs/epics and no auto-cycle file in any case, IVOL finds lc/DOCS as lc/docs and its upper-case alias as the same file while SVOL finds neither, the preload makes stat and lstat of the run throw EIO, misnamed is a folder not named orchestrate, and linkrun/orchestrate resolves to it', () => {
  const swapLstat = (io, p) => { try { const a = io.lstat(p), b = io.lstat(p.toUpperCase()); return a.ino === b.ino && a.dev === b.dev } catch (e) { return e.code } }
  assert.deepEqual(fs.readdirSync(path.join(uc, '.doctrine/records')), ['Orchestrate'])
  assert.ok(!fs.readdirSync(path.join(lc, 'docs')).some((n) => n.toLowerCase() === 'epics'))
  assert.ok(!fs.readdirSync(path.join(lc, '.doctrine')).some((n) => n.toLowerCase().startsWith('auto-cycle')))
  assert.equal(IVOL.realpath(path.join(lc, 'DOCS')), path.join(lc, 'docs'))
  assert.equal(swapLstat(IVOL, path.join(lc, 'docs')), true)
  assert.throws(() => SVOL.realpath(path.join(lc, 'DOCS')), (e) => e.code === 'ENOENT')
  assert.equal(swapLstat(SVOL, path.join(lc, 'docs')), 'ENOENT')
  assert.equal(preloadCode('statSync', run), 'EIO')
  assert.equal(preloadCode('lstatSync', run), 'EIO')
  assert.ok(fs.statSync(run).isDirectory())
  assert.ok(fs.statSync(misnamed).isDirectory())
  assert.notEqual(path.basename(misnamed), 'orchestrate')
  assert.equal(fs.realpathSync(linkRun), fs.realpathSync(misnamed))
})

test('3r: without the guard: under the pipe preload a 200,000-byte write followed at once by exit is cut short, and one that exits in its callback is whole', () => {
  const piped = (code) => node(['--import', pathToFileURL(asyncPipe).href, '-e', code]).stdout.length
  assert.ok(piped("process.stdout.write('x'.repeat(200000)); process.exit(0)") < 200000)
  assert.equal(piped("process.stdout.write('x'.repeat(200000), () => process.exit(0))"), 200000)
})

test('3s: without the guard: lc\'s own folder name holds a capital, and IVOL finds its lower-case name as the same folder on the device of the temp dir above it', () => {
  assert.notEqual(path.basename(lc), path.basename(lc).toLowerCase())
  const a = IVOL.lstat(lc), b = IVOL.lstat(path.join(tmp, 'lc')), up = IVOL.lstat(tmp)
  assert.equal(a.ino, b.ino)
  assert.equal(a.dev, b.dev)
  assert.equal(a.dev, up.dev)
})

test('3h (real volume): without guardReal: on a case-insensitive temp volume the real DOCS/PROJECT.md resolves to docs/PROJECT.md',
  { skip: !insensitive && 'the temp volume is case-sensitive' }, () => {
    assert.equal(fs.realpathSync.native(path.join(orch, 'DOCS/PROJECT.md')), path.join(orch, 'docs/PROJECT.md'))
  })

test('3i: without the guard: the ESC paths are four distinct names, holding LF, ?, a backslash then n, and CR', () => {
  assert.equal(new Set(list(ESC)).size, 4)
  assert.ok(ESC[0].includes('\n'))
  assert.ok(ESC[1].includes('?'))
  assert.ok(ESC[2].includes('\\n'))
  assert.ok(ESC[3].includes('\r'))
})
