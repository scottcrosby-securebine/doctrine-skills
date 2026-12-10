// node:test suite driving hooks/dctr-restore.mjs as hooks.json registers it: one process per run, its payload on stdin.
// A title starting with an old clause id, or a range of them, ports those clauses of the deleted
// hooks/dctr-restore.selftest.mjs, its clauses that run the hook (2a to 2h, 1a to 1l) or its fixture proofs (3a, 3b,
// 3c, 3e); a title starting "codex" and a clause id ports that restore case of the deleted hooks/dctr-codex.hooks.selftest.mjs,
// named below; a title with no clause id ports no clause. The old file's runs happen as it ran them: once, in its order, over one sandbox
// built at load (a temp dir set as every child's TMPDIR, holding the old file's fixture projects and a tripwire `herdr`
// first on PATH that touches a file if it is ever run). seq() makes those runs the first time any test calls it and
// records what each old clause observed at the point the old file observed it (the restore files after 2f's no-pane
// run, the session-start markers after 2h, the tripwire and the sess-1 hook log after 1j), and the restore files after
// 2a to 2d and after 2e, which this port adds, so
// each test asserts its own clause's observations, whether it runs alone or with the others, and 3a to 3c read the
// projects the hook ran on. Each old clause's conjuncts are asserted. It also carries the restore cases of
// the deleted hooks/dctr-codex.hooks.selftest.mjs (its clauses 1a, 1a2 and the SessionStart run of 1f) on the captured Codex
// payloads in dctr-codex.fixtures.mjs, each in a sandbox of its own, with session id, transcript_path and cwd pointed at
// it. Each child's environment is built here: the variables named in CLEARED are taken out, and each run names the
// terminal host it stands in. A child that times out, dies on a signal or cannot be spawned throws. A title names the
// inputs its test runs and the outcome it asserts for each, nothing beyond those inputs.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { STATE_LINE } from './dctr-record.mjs'
import { restoreContext, RESTORE_MAX } from './dctr-kickoff.mjs'
import { UNDER_CLAUDE_WHY } from './dctr-codexhost.mjs'
import * as F from './dctr-codex.fixtures.mjs'

const hook = path.join(import.meta.dirname, 'dctr-restore.mjs')
const root = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-restore-int-')))
// A root holding a colon cannot be put on PATH and one holding a newline splits a hook.log message: the file refuses
// to run there, so no test passes on it. A root long enough to cut a fixture's facts is refused by fixture() below.
if (/[:\n]/.test(root)) { fs.rmSync(root, { recursive: true, force: true }); throw new Error(`TMPDIR gives a sandbox root this file cannot run in (a colon or a newline): ${JSON.stringify(root)}`) }
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }))

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const parsed = (s) => { try { return JSON.parse(s) } catch { return undefined } }
const readJson = (file) => { try { return parsed(fs.readFileSync(file, 'utf8')) } catch { return undefined } }
const shq = (s) => `'${s.replace(/'/g, `'\\''`)}'`

// ---------------------------------------------------------------- the old selftest's fixture texts, copied verbatim

const LONG = 'x'.repeat(5000)
const recordText = (state, wrapper = 'Wrapper: doctrine:doctrine-code. Opened 2026-09-20T09:00:00Z.') =>
  ['# e8-fixture record', wrapper, '', '- State: Open', '- round: 1 closed 2026-09-23T10:00:00Z at abc1234 blockers 0 alarm 0', `- State: ${state}`, ''].join('\n')
const memoryText = (handoff) => ['# Session memory', '', '## Next Session Kickoff', `handoff: ${handoff} | state: none`, 'Pick up the phase.', ''].join('\n')
const handoffText = (record) => ['supersedes: none', 'phase: `e8-fixture`, state: Open', `record: \`${record}\` last state line 6`,
  'wrapper: doctrine-code', 'invoke doctrine:doctrine first', '', '# Handoff', 'body', ''].join('\n')
const clear = (cwd, more = {}) => ({ hook_event_name: 'SessionStart', source: 'clear', session_id: 'sess-1', transcript_path: '/t.jsonl', cwd, ...more })

const TUI = { HERDR_ENV: '1', TERM_PROGRAM: 'herdr' }
// herdr-core, measured 2026-11-21 (hc 0.1.21, herdr 0.9.5): a core first started from a herdr TUI pane hands that pane's
// HERDR_* variables to every terminal it runs.
const CORE = { HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_TAB_ID: 'w2Z:t1', HERDR_WORKSPACE_ID: 'w2Z', HERDR_SOCKET_PATH: '/u/.config/herdr/herdr.sock' }
// The herdr, herdr-core, Claude Code and containment variables of the shell running this file, taken out of every
// child's environment so none reaches a run that does not name it.
const CLEARED = ['CLAUDE_PROJECT_DIR', 'HERDR_PANE_ID', 'HERDR_ENV', 'HC_TERMINAL_ID', 'TERM_PROGRAM', 'HERDR_TAB_ID', 'HERDR_WORKSPACE_ID', 'HERDR_SOCKET_PATH', 'CLAUDE_CODE_SESSION_ID', 'DCTR_VIEW_REQUEST_DIR']

// ---------------------------------------------------------------- a sandbox

let n = 0
function sandbox() {
  const dir = path.join(root, `s${++n}`)
  const bin = path.join(dir, 'bin'); fs.mkdirSync(bin, { recursive: true })
  const tripwire = path.join(dir, 'herdr-was-called')
  fs.writeFileSync(path.join(bin, 'herdr'), `#!/bin/sh\n: > ${shq(tripwire)}\nexit 0\n`)
  fs.chmodSync(path.join(bin, 'herdr'), 0o755)
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: dir }
  for (const k of CLEARED) delete env[k]
  const run = (payload, extraEnv = {}, input = JSON.stringify(payload)) => {
    const r = spawnSync('node', [hook], { input, env: { ...env, ...extraEnv }, encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL' })
    if (r.error || r.signal) throw new Error(`the hook did not run to an exit: ${r.error?.code ?? r.error?.message ?? r.signal}`)
    return { code: r.status, out: r.stdout, err: r.stderr }
  }
  /** A project dir with a memory file, a handoff, and a record in-repo or in a sibling tracking repo. */
  const fixture = (name, { state = 'Open', where = 'in-repo', memory = true, handoff = 'docs/handoffs/h.md', writeHandoff = true, writeRecord = true } = {}) => {
    const parent = path.join(dir, name)
    const proj = path.join(parent, 'proj')
    const ref = where === 'sibling' ? 'track/.doctrine/records/r.md' : '.doctrine/records/r.md'
    const recordAbs = where === 'sibling' ? path.join(parent, ref) : path.join(proj, ref)
    if (memory) write(path.join(proj, 'SESSION_MEMORY.md'), memoryText(handoff))
    if (writeHandoff && handoff !== 'none') write(path.join(proj, handoff), handoffText(ref))
    if (writeRecord) write(recordAbs, recordText(state))
    fs.mkdirSync(proj, { recursive: true })
    // The facts this fixture's paths would give must keep its quoted state line, record path and handoff path whole
    // under RESTORE_MAX, or a correct run would fail the comparisons; such a root is removed and refused, never run.
    const facts = restoreContext({ phase: 'e8-fixture', state: state.split('.')[0], stateLine: `- State: ${state}`, recordPath: recordAbs, wrapper: 'doctrine-code', handoffPath: path.join(proj, handoff) })
    if (!(facts.length < RESTORE_MAX && facts.includes(`"- State: ${state}"`) && facts.includes(recordAbs) && facts.includes(path.join(proj, handoff)))) { fs.rmSync(root, { recursive: true, force: true }); throw new Error(`TMPDIR gives a sandbox root too long for fixture ${name}'s facts to fit under ${RESTORE_MAX} characters: ${JSON.stringify(root)}`) }
    return { proj, ref, recordAbs }
  }
  const autocycle = path.join(dir, 'dctr-autocycle')
  const restored = (token) => path.join(autocycle, `pane-${token}.restored`)
  // A listing that cannot be read is reported as one entry naming why, which no expected list holds, never thrown.
  const listed = (re) => { if (!fs.existsSync(autocycle)) return []; try { return fs.readdirSync(autocycle).filter((f) => re.test(f)).sort() } catch (e) { return [`<unreadable ${e.code}>`] } }
  const restoredFiles = () => listed(/\.restored$/)
  const startFile = (recordAbs) => path.join(autocycle, `start-${crypto.createHash('sha1').update(path.resolve(recordAbs)).digest('hex').slice(0, 16)}`)
  // Each hook.log line is an ISO timestamp, a space, and the message (the root holds no newline, so no message does).
  const logMessages = (session) => { try { return fs.readFileSync(path.join(dir, `dctr-${session}`, 'hook.log'), 'utf8').split('\n').filter(Boolean).map((l) => l.replace(/^\S+ /, '')) } catch { return [] } }
  const herdrCalled = () => fs.existsSync(tripwire)
  return { dir, env, run, fixture, restored, listed, restoredFiles, startFile, logMessages, herdrCalled }
}

/** The one SessionStart object the hook prints when it injects the facts for fixture `f`. */
const injected = (f, state, stateLine, wrapper = 'doctrine-code') => ({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: restoreContext({
  phase: 'e8-fixture', state, stateLine, recordPath: f.recordAbs, wrapper, handoffPath: path.join(f.proj, 'docs/handoffs/h.md'),
}) } })
/** Old clause 2's facts check, each conjunct asserted where it ran, then the whole object. */
function assertFacts(res, f, state, label) {
  const j = parsed(res.out)
  assert.notEqual(j, undefined, `${label}: stdout is not JSON: ${res.out} ${res.err}`)
  assert.ok(j !== null && typeof j === 'object', `${label}: stdout is not a JSON object: ${res.out}`)
  const t = j.hookSpecificOutput?.additionalContext
  assert.equal(Object.keys(j).length, 1, label)
  assert.equal(j.hookSpecificOutput?.hookEventName, 'SessionStart', label)
  assert.equal(typeof t, 'string', label)
  assert.ok(t.length < RESTORE_MAX, label)
  assert.ok(t.includes('e8-fixture'), label)
  assert.ok(t.includes(f.recordAbs), label)
  assert.ok(t.includes(`"- State: ${state}"`), label)
  assert.ok(t.includes('doctrine:doctrine-code'), label)
  assert.ok(t.includes(path.join(f.proj, 'docs/handoffs/h.md')), label)
  assert.equal(res.code, 0, label)
  assert.deepEqual(j, injected(f, state.split('.')[0], `- State: ${state}`), label)
}
const lineCount = (file) => { try { const t = fs.readFileSync(file, 'utf8'); return t.split('\n').length - (t.endsWith('\n') ? 1 : 0) } catch { return undefined } }
const lastState = (file) => fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => STATE_LINE.test(l)).at(-1)

// ---------------------------------------------------------------- the old selftest's sandbox and fixtures, built at load

const sb = sandbox()
const openIn = sb.fixture('open-in'), openSib = sb.fixture('open-sib', { where: 'sibling' })
const blkIn = sb.fixture('blk-in', { state: 'Blocked. Q1 open' }), blkSib = sb.fixture('blk-sib', { state: 'Blocked. Q1 open', where: 'sibling' })
const exited = sb.fixture('exited', { state: 'Exited.' })
const noMem = sb.fixture('no-mem', { memory: false }), noneHo = sb.fixture('none-ho', { handoff: 'none' })
const noHo = sb.fixture('no-ho', { writeHandoff: false }), noRec = sb.fixture('no-rec', { writeRecord: false })
const long = sb.fixture('long'); write(long.recordAbs, recordText(`Open ${LONG}`))

// Each stand-down run with no pane: its label, what it is, its run arguments, and the reason stderr must name.
const STANDDOWNS = [
  ['1a', 'source startup', () => [clear(openIn.proj, { source: 'startup' })], 'source is startup, not clear'],
  ['1b', 'source resume', () => [clear(openIn.proj, { source: 'resume' })], 'source is resume, not clear'],
  ['1c', 'source compact', () => [clear(openIn.proj, { source: 'compact' })], 'source is compact, not clear'],
  ['1d', 'a clear carrying agent_id', () => [clear(openIn.proj, { agent_id: 'ad1a7dbb0d453a08d' })], 'a subagent event'],
  ['1d2', 'a clear carrying an empty agent_id', () => [clear(openIn.proj, { agent_id: '' })], 'a subagent event'],
  ['1d3', 'a clear carrying a null agent_id', () => [clear(openIn.proj, { agent_id: null })], 'a subagent event'],
  ['1e', 'an Exited record (SC1)', () => [clear(exited.proj)], `the record ${exited.recordAbs} last state line reads "Exited.", not Open or Blocked`],
  ['1f', 'no memory file', () => [clear(noMem.proj)], `could not read the memory file ${path.join(noMem.proj, 'SESSION_MEMORY.md')} (ENOENT)`],
  ['1g', 'handoff: none', () => [clear(noneHo.proj)], 'the kickoff names no handoff'],
  ['1h', 'a named handoff that is missing', () => [clear(noHo.proj)], `could not read the handoff ${path.join(noHo.proj, 'docs/handoffs/h.md')} (ENOENT)`],
  ['1i', 'a named record that is missing', () => [clear(noRec.proj)], `the record .doctrine/records/r.md named by ${path.join(noRec.proj, 'docs/handoffs/h.md')} was not found`],
  ['1j', 'an unreadable payload', () => [null, {}, 'not json'], 'hook payload was not readable JSON'],
]
const CASES_2 = [['2a', openIn, 'Open', 'cwd'], ['2b', openSib, 'Open', 'cwd'],
  ['2c', blkIn, 'Blocked. Q1 open', 'CLAUDE_PROJECT_DIR'], ['2d', blkSib, 'Blocked. Q1 open', 'CLAUDE_PROJECT_DIR']]

// The old file's runs, once, in its order, each observation taken where the old file took it. A failure to run is kept
// and thrown to every caller, so the sandbox is never run twice.
let seqResult
function seq() {
  if (seqResult) { if (seqResult.error) throw seqResult.error; return seqResult.value }
  try {
    const o = {}
    o.r2 = CASES_2.map(([, f, , via]) => (via === 'cwd' ? sb.run(clear(f.proj)) : sb.run(clear('/nowhere'), { CLAUDE_PROJECT_DIR: f.proj })))
    o.filesAfter2d = sb.restoredFiles()
    o.r2e = sb.run(clear(long.proj))
    o.filesAfter2e = sb.restoredFiles()
    o.rNoPane = sb.run(clear(openIn.proj))
    o.filesAfterNoPane = sb.restoredFiles()
    o.rPane = sb.run(clear(openIn.proj, { session_id: 'sess-new', transcript_path: '/new.jsonl' }), { ...TUI, HERDR_PANE_ID: 'w7:p3' })
    o.rf = readJson(sb.restored('w7_p3'))
    o.rSkip = sb.run(clear(exited.proj, { session_id: 'sess-skip' }), { ...TUI, HERDR_PANE_ID: 'w7:p4' })
    o.w7p4 = fs.existsSync(sb.restored('w7_p4'))
    o.rCore = sb.run(clear(openIn.proj, { session_id: 'sess-core' }), CORE)
    o.w2Zp1 = fs.existsSync(sb.restored('w2Z_p1'))
    o.rfCore = readJson(sb.restored('t17'))
    o.filesAfterCore = sb.restoredFiles()
    o.started = readJson(sb.startFile(openIn.recordAbs))
    o.openLines = lineCount(openIn.recordAbs)
    o.exitedStart = fs.existsSync(sb.startFile(exited.recordAbs))
    o.r1 = STANDDOWNS.map(([, , args]) => sb.run(...args()))
    o.tripped = sb.herdrCalled()
    o.log = sb.logMessages('sess-1')
    seqResult = { value: o }
    return o
  } catch (error) { seqResult = { error }; throw error }
}

// ---------------------------------------------------------------- clause 2: an open phase is restored

test('2a to 2d: an Open record in-repo and in a sibling repo with the project dir from cwd, and a Blocked one in each with it from CLAUDE_PROJECT_DIR (cwd /nowhere), no pane: exit 0 and one SessionStart object whose facts name e8-fixture, the record path, the quoted last state line, wrapper doctrine:doctrine-code and the handoff, under RESTORE_MAX; no restore file after them', () => {
  const o = seq()
  CASES_2.forEach(([label, f, state], i) => assertFacts(o.r2[i], f, state, label))
  assert.deepEqual(o.filesAfter2d, [])
})

test('2e: an Open record whose last state line is Open followed by 5,000 x\'s, no pane: one SessionStart object whose text is non-empty, under RESTORE_MAX, and keeps e8-fixture, the record path and doctrine:doctrine-code, with an ellipsis; 2e\'s run writes no restore file', () => {
  const o = seq()
  const j = parsed(o.r2e.out)
  const lt = j?.hookSpecificOutput?.additionalContext ?? ''
  assert.equal(typeof lt, 'string', `additionalContext is not a string: ${o.r2e.out}`)
  assert.ok(lt.length > 0, `length ${lt.length}`)
  assert.ok(lt.length < RESTORE_MAX, `length ${lt.length}`)
  for (const part of ['e8-fixture', long.recordAbs, 'doctrine:doctrine-code', '…']) assert.ok(lt.includes(part), part)
  assert.equal(o.r2e.code, 0)
  assert.deepEqual(j, injected(long, 'Open', `- State: Open ${LONG}`))
  assert.deepEqual(o.filesAfter2e.filter((f) => !o.filesAfter2d.includes(f)), [])
})

test('2f: after 2a to 2e, the Open in-repo record cleared again with no pane injects and no restore file exists; in herdr TUI pane w7:p3 with session sess-new and transcript /new.jsonl it injects and writes pane-w7_p3.restored holding exactly that session id and transcript path; the Exited record in pane w7:p4 prints nothing and writes no restore file (B5)', () => {
  const o = seq()
  assertFacts(o.rNoPane, openIn, 'Open', 'no pane')
  assert.deepEqual(o.filesAfterNoPane, [])
  assert.ok(o.rPane.out.includes('additionalContext'), o.rPane.out)
  assert.deepEqual(parsed(o.rPane.out), injected(openIn, 'Open', '- State: Open'))
  assert.equal(o.rf?.session_id, 'sess-new')
  assert.equal(o.rf?.transcript_path, '/new.jsonl')
  assert.deepEqual(o.rf, { session_id: 'sess-new', transcript_path: '/new.jsonl' })
  assert.equal(o.rSkip.out, '')
  assert.equal(o.w7p4, false)
})

test('2h: after 2f, in herdr-core terminal t17 with the leaked HERDR_* variables (pane id w2Z:p1), session sess-core and transcript /t.jsonl, the Open in-repo record injects the facts and writes pane-t17.restored holding exactly that session id and transcript path, and none for the leaked pane id: the restore files are pane-t17.restored and 2f\'s pane-w7_p3.restored (E20-R48)', () => {
  const o = seq()
  assertFacts(o.rCore, openIn, 'Open', 'herdr-core')
  assert.equal(o.w2Zp1, false)
  assert.deepEqual(o.rfCore, { session_id: 'sess-core', transcript_path: '/t.jsonl' })
  assert.deepEqual(o.filesAfterCore, ['pane-t17.restored', 'pane-w7_p3.restored'])
})

test('2g: after 2a to 2h, the Open in-repo record\'s session start is its line count, 6, and the Exited record, stood down in 2f\'s pane w7:p4, has none (RB3-2)', () => {
  const o = seq()
  assert.equal(o.started, o.openLines)
  assert.equal(o.started, 6)
  assert.equal(o.exitedStart, false)
})

// ---------------------------------------------------------------- clause 1: every reason to stand down

test('1a to 1j: after 2g, sources startup, resume and compact, a clear carrying a non-empty, an empty and a null agent_id, an Exited record, no memory file, handoff: none, a missing handoff, a missing record, and a payload that is not JSON, no pane: each exits 0 with nothing on stdout and a restore skipped reason on stderr, that reason being the one its row names', () => {
  const o = seq()
  assert.equal(STANDDOWNS.length, 12)
  STANDDOWNS.forEach(([label, what, , why], i) => {
    const res = o.r1[i]
    assert.equal(res.code, 0, `${label} ${what}`)
    assert.equal(res.out, '', `${label} ${what}`)
    assert.match(res.err, /restore skipped — \S/, `${label} ${what}`)
    assert.ok(res.err.includes(`restore skipped — ${why}\n`), `${label} ${what}: ${res.err}`)
  })
})

test('1k: after every run of 2a to 2h and 1a to 1j, the tripwire herdr on PATH never fired', () => {
  assert.equal(seq().tripped, false)
})

test('1l: after 2a to 1j, the hook log of sess-1 under TMPDIR holds one line per sess-1 run in run order: the injections of 2a, 2b, 2c, 2d, 2e and 2f\'s no-pane run, then the skip lines of 1a to 1i (1d2 and 1d3 among them) with their reasons, seventeen in all', () => {
  const o = seq()
  const inj = (f, state) => `SessionStart restore injected — e8-fixture ${state}, record ${f.recordAbs}`
  const expected = [inj(openIn, 'Open'), inj(openSib, 'Open'), inj(blkIn, 'Blocked'), inj(blkSib, 'Blocked'), inj(long, 'Open'), inj(openIn, 'Open'),
    ...STANDDOWNS.filter(([label]) => label !== '1j').map(([, , , why]) => `SessionStart restore skipped — ${why}`)]
  assert.ok(o.log.length >= 14, String(o.log.length))
  assert.deepEqual(o.log, expected)
  assert.equal(expected.length, 17)
})

// ---------------------------------------------------------------- clause 3: the fixtures carry it, read after the runs

test('3a: after every run, without the hook, the Open records in-repo and in a sibling repo end on - State: Open, the Blocked ones on a Blocked state line, and the Exited one on - State: Exited. after an earlier Open', () => {
  seq()
  for (const f of [openIn, openSib]) assert.equal(lastState(f.recordAbs), '- State: Open')
  for (const f of [blkIn, blkSib]) assert.ok(lastState(f.recordAbs).startsWith('- State: Blocked'))
  assert.equal(lastState(exited.recordAbs), '- State: Exited.')
  assert.ok(fs.readFileSync(exited.recordAbs, 'utf8').includes('- State: Open'))
})

test('3e: without the hook, the CORE fixture 2h ran on carries HC_TERMINAL_ID, a TERM_PROGRAM other than herdr, HERDR_ENV 1 and the leaked pane id w2Z:p1, and TUI carries TERM_PROGRAM herdr', () => {
  assert.equal(Boolean(CORE.HC_TERMINAL_ID), true)
  assert.notEqual(CORE.TERM_PROGRAM, 'herdr')
  assert.equal(CORE.HERDR_ENV, '1')
  assert.equal(CORE.HERDR_PANE_ID, 'w2Z:p1')
  assert.equal(TUI.TERM_PROGRAM, 'herdr')
})

test('3b: after every run, without the hook, the Open and Blocked sibling records do not exist under the project dir and do exist under its parent', () => {
  seq()
  for (const f of [openSib, blkSib]) {
    assert.equal(fs.existsSync(path.join(f.proj, f.ref)), false)
    assert.equal(fs.existsSync(path.join(path.dirname(f.proj), f.ref)), true)
  }
})

test('3c: after every run, without the hook, the no-memory fixture has no SESSION_MEMORY.md, the handoff: none one says handoff: none, the missing-handoff one has no handoff, the missing-record one has its handoff and no record, and the long one\'s last state line is over RESTORE_MAX', () => {
  seq()
  assert.equal(fs.existsSync(path.join(noMem.proj, 'SESSION_MEMORY.md')), false)
  assert.ok(fs.readFileSync(path.join(noneHo.proj, 'SESSION_MEMORY.md'), 'utf8').includes('handoff: none |'))
  assert.equal(fs.existsSync(path.join(noHo.proj, 'docs/handoffs/h.md')), false)
  assert.equal(fs.existsSync(path.join(noRec.proj, 'docs/handoffs/h.md')), true)
  assert.equal(fs.existsSync(noRec.recordAbs), false)
  assert.ok(lastState(long.recordAbs).length > RESTORE_MAX)
})

test('CLEARED holds exactly its ten herdr, herdr-core, Claude Code and containment variable names, and the sandbox environment holds none of them', () => {
  assert.deepEqual(CLEARED, ['CLAUDE_PROJECT_DIR', 'HERDR_PANE_ID', 'HERDR_ENV', 'HC_TERMINAL_ID', 'TERM_PROGRAM', 'HERDR_TAB_ID', 'HERDR_WORKSPACE_ID', 'HERDR_SOCKET_PATH', 'CLAUDE_CODE_SESSION_ID', 'DCTR_VIEW_REQUEST_DIR'])
  for (const k of CLEARED) assert.equal(k in sb.env, false, k)
})

test('in the sandbox environment the name herdr resolves to the sandbox\'s tripwire, the first herdr on its PATH', () => {
  const r = spawnSync('/bin/sh', ['-c', 'command -v herdr'], { env: sb.env, encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL' })
  if (r.error || r.signal) throw new Error(`sh did not run: ${r.error?.code ?? r.signal}`)
  assert.equal(r.stdout.trim(), path.join(sb.dir, 'bin', 'herdr'))
})

// ---------------------------------------------------------------- beyond the old selftest

test('an Open record carrying its own line wrapper: doctrine-debug under a handoff naming doctrine-code: the injected facts name wrapper doctrine:doctrine-debug, the record\'s', () => {
  const own = sandbox()
  const f = own.fixture('own-wrapper')
  write(f.recordAbs, recordText('Open').replace('\n- State: Open\n- round', '\nwrapper: doctrine-debug\n- State: Open\n- round'))
  const res = own.run(clear(f.proj))
  assert.equal(res.code, 0, res.err)
  assert.deepEqual(parsed(res.out), injected(f, 'Open', '- State: Open', 'doctrine-debug'))
  assert.ok(parsed(res.out).hookSpecificOutput.additionalContext.includes('wrapper doctrine:doctrine-debug'))
  assert.ok(fs.readFileSync(f.recordAbs, 'utf8').includes('\nwrapper: doctrine-debug\n'))
  assert.ok(fs.readFileSync(path.join(f.proj, 'docs/handoffs/h.md'), 'utf8').includes('\nwrapper: doctrine-code\n'))
  assert.equal(own.herdrCalled(), false)
})

// ---------------------------------------------------------------- Codex: the captured SessionStart payloads

/** A Codex-shaped run: the captured payload with its session id, an empty rollout file in the sandbox as its
 *  transcript_path and the fixture project as its cwd; CLAUDE_PROJECT_DIR names an empty decoy, as a Codex session
 *  inherits one from whatever launched it, and the run stands in a herdr TUI pane wX:p1. */
function codexRun(box, f, base, id, more = {}, extraEnv = {}) {
  const transcript = path.join(box.dir, 'sessions', `rollout-2026-09-28T18-52-46-${id}.jsonl`); write(transcript, '')
  const decoy = path.join(box.dir, 'decoy'); fs.mkdirSync(decoy, { recursive: true })
  return { transcript, res: box.run({ ...base, session_id: id, transcript_path: transcript, cwd: f.proj, ...more }, { ...TUI, HERDR_PANE_ID: 'wX:p1', CLAUDE_PROJECT_DIR: decoy, ...extraEnv }) }
}

test('codex 1a: the captured Codex SessionStart clear for session r-new, with CLAUDE_PROJECT_DIR naming an empty decoy, injects the facts of the record its cwd reaches, under RESTORE_MAX, and writes pane-wX_p1.restored holding r-new and its rollout path; herdr never called', () => {
  const box = sandbox()
  const f = box.fixture('codex')
  const { transcript, res } = codexRun(box, f, F.SS_CLEAR, 'r-new')
  assert.equal(res.code, 0, res.err)
  assert.deepEqual(parsed(res.out), injected(f, 'Open', '- State: Open'))
  assert.ok(parsed(res.out).hookSpecificOutput.additionalContext.length < RESTORE_MAX)
  assert.deepEqual(readJson(box.restored('wX_p1')), { session_id: 'r-new', transcript_path: transcript })
  assert.equal(box.herdrCalled(), false)
})

test('codex 1a2: the captured Codex SessionStart compact and startup, and a captured clear carrying agent_id a1 and agent_type worker, each exit 0 with nothing on stdout and write no restore file; herdr never called', () => {
  const box = sandbox()
  const f = box.fixture('codex')
  for (const [label, base, id, more] of [['compact', F.SS_COMPACT, 'r-c', {}], ['startup', F.SS_STARTUP, 'r-s', {}], ['clear with agent_id', F.SS_CLEAR, 'r-a', { agent_id: 'a1', agent_type: 'worker' }]]) {
    const { res } = codexRun(box, f, base, id, more)
    assert.equal(res.code, 0, label)
    assert.equal(res.out, '', label)
  }
  assert.deepEqual(box.restoredFiles(), [])
  assert.equal(box.herdrCalled(), false)
})

test('codex 1f: the captured Codex SessionStart clear for session u3 with CLAUDE_CODE_SESSION_ID set (a Codex process under a Claude Code session) exits 0 with nothing on stdout, names UNDER_CLAUDE_WHY on stderr, writes no restore file and no session start, and leaves the record unchanged; herdr never called (N1)', () => {
  const box = sandbox()
  const f = box.fixture('codex')
  const before = fs.readFileSync(f.recordAbs, 'utf8')
  const { res } = codexRun(box, f, F.SS_CLEAR, 'u3', {}, { CLAUDE_CODE_SESSION_ID: 'c1a0de00-0000-4000-8000-00000000000c' })
  assert.equal(res.code, 0)
  assert.equal(res.out, '')
  assert.ok(res.err.includes(`restore skipped — ${UNDER_CLAUDE_WHY}\n`), res.err)
  assert.deepEqual(box.restoredFiles(), [])
  assert.deepEqual(box.listed(/^start-/), [])
  assert.equal(fs.readFileSync(f.recordAbs, 'utf8'), before)
  assert.equal(box.herdrCalled(), false)
})

test('the codex payloads are, without the hook, a SessionStart clear, compact and startup, each with a rollout- transcript_path', () => {
  assert.deepEqual([F.SS_CLEAR.source, F.SS_COMPACT.source, F.SS_STARTUP.source], ['clear', 'compact', 'startup'])
  for (const p of [F.SS_CLEAR, F.SS_COMPACT, F.SS_STARTUP]) {
    assert.equal(p.hook_event_name, 'SessionStart')
    assert.match(p.transcript_path, /\/rollout-[^/]+\.jsonl$/)
  }
})

test('the tripwire herdr, run by hand with an empty PATH, touches the file herdrCalled reads, and the same script written for a directory whose name holds a $, spaces and a quote touches its file', () => {
  const box = sandbox()
  assert.equal(box.herdrCalled(), false)
  const r = spawnSync(path.join(box.dir, 'bin', 'herdr'), [], { env: { PATH: '' }, timeout: 10000, killSignal: 'SIGKILL' })
  if (r.error || r.signal) throw new Error(`the tripwire did not run: ${r.error?.code ?? r.signal}`)
  assert.equal(box.herdrCalled(), true)
  const odd = path.join(box.dir, `odd $USER 'q'`); fs.mkdirSync(odd, { recursive: true })
  const bin = path.join(odd, 'herdr'), trip = path.join(odd, 'tripped')
  fs.writeFileSync(bin, `#!/bin/sh\n: > ${shq(trip)}\nexit 0\n`); fs.chmodSync(bin, 0o755)
  const r2 = spawnSync(bin, [], { timeout: 10000, killSignal: 'SIGKILL' })
  if (r2.error || r2.signal) throw new Error(`the odd tripwire did not run: ${r2.error?.code ?? r2.signal}`)
  assert.equal(fs.existsSync(trip), true)
})
