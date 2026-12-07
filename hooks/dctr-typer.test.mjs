// node:test fast suite for hooks/dctr-typer.mjs, the auto-cycle typer, run in process with no child process, no tmp
// dir and no herdr. The typer exports nothing and runs its loop when loaded (E20-R15), so this file tests the
// decisions its loop imports, called as the typer calls them: typerStep, typedAfter, userTyped, transcriptEntries and
// TYPER_TIMES from dctr-typerstep.mjs; pausedSinceClaim, autoCycleActive, stopFileRepo, repoOf, pauseReason,
// R17_WHY, READY_STATUSES and RESUME_LINE from dctr-pauses.mjs; composerIdle and codexAborted from dctr-codexhost.mjs. It also
// tests promptGate from dctr-pauses.mjs, which the typer does not import: the prompt gate's decision, which the resume
// line the typer types passes through. One test calls transcriptEntries with no host, which the typer never does, as
// the old clause 1j3 did. The process the typer is, its herdr calls and its record writes are tested in
// hooks/dctr-typer.integration.test.mjs.
//
// Every typerStep observation carries every key the typer's loop passes. `ts` builds it from BASE, whose values are
// ones the loop passes: the clear stage, auto-cycle active, no stop file, no pause since the claim, no other claim, herdr reading the
// pane idle, unfocused and on the old session, nothing new in the old transcript, no line mid-write, no restore file,
// no resume sent, no first turn, nothing waited, timings T, and host undefined, composer null and gated null, as on
// Claude Code, whose launch carries no host and whose typer reads no pane text and no gated marker. typedNew and
// aborted take what the typer passes for the stage and restore file unless a test sets them: past the /clear with a
// restore file the new transcript is read, so typedNew is false, and aborted, in the confirm stage, is false on Codex
// and undefined on Claude Code (only the Codex reader adds it); otherwise both are null. A title names each fact its
// test sets apart from BASE and the answer it asserts for that observation; a fact it does not name is BASE's. A fact a
// test sets is not always one the loop can produce beside the others: some rows set a combination the loop does not
// reach, to pin which check comes first. Among them: a failed pane reading on a record no longer active (the loop
// reads no pane there and passes null), notIdle on a focused pane (the loop resets it to 0), sessionWait with no
// restore file (the loop passes 0), and the ported synthetic sweep, which passes one resume sent and typedNew false on
// every row. The production-shaped sweep's rows are observations the Claude Code loop can pass after the /clear at T: in
// the resume stage no resume sent, with no restore file sessionWait 0 and waited no more than T.restore, where the loop
// pauses, a restore file first seen (sessionWait 0) at waited no more than T.restore, sessionWait never more than waited,
// and a row not yet cycled only where every earlier poll can have read herdr on the old session and no restore file;
// in the confirm stage a restore file, the cycle flag already set, nothing typed, one resume sent with sessionWait no
// less than waited, or two with waited no more than T.firstTurn, where R15 fires, and sessionWait at least waited plus
// T.firstTurn, since the second resume goes no sooner than T.firstTurn into the first confirm. A row with a restore
// file past a wait bound (waited 500, or sessionWait past T.session) is one a focused pane can reach, as the loop waits
// on a focused pane with no limit. No pane reading is missing, as the loop reads the pane while auto-cycle is active.
// Every module-scope table, emptied, trips a test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { typerStep, typedAfter, userTyped, transcriptEntries, TYPER_TIMES } from './dctr-typerstep.mjs'
import { pausedSinceClaim, R17_WHY, RESUME_LINE, promptGate, autoCycleActive, stopFileRepo, repoOf, pauseReason, READY_STATUSES } from './dctr-pauses.mjs'
import { composerIdle, codexAborted } from './dctr-codexhost.mjs'
import { parseRecord } from './dctr-record.mjs'
import * as F from './dctr-codex.fixtures.mjs'

// A table's rows inside a test, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// A module-scope case table: its own test fails when it is emptied, so an empty table trips a test, not the load.
const table = (name, t) => { test(`the ${name} table holds at least one case`, () => rows(t)); return t }

const T = { poll: 20, idle: 150, restore: 400, session: 400, firstTurn: 300 }
const idle = { status: 'idle', focused: false, session: 'old' }
const BASE = {
  stage: 'clear', active: true, stopRepo: null, pausedSinceClaim: false, pane: idle, oldSession: 'old', restore: null, resumes: 0,
  times: T, cycled: false, otherClaim: false, midWrite: null, grew: false, host: undefined, composer: null, gated: null,
  firstTurn: false, absentFor: 0, waited: 0, notIdle: 0, sessionWait: 0,
}
// The typer reads the new transcript only past the /clear with a restore file: typedNew false there, else null; aborted
// is the reader's in the confirm stage (false on Codex, undefined on Claude Code) and null wherever none was read.
const ts = (o) => {
  const obs = { ...BASE, ...o }
  const read = obs.stage !== 'clear' && Boolean(obs.restore)
  if (!('typedNew' in o)) obs.typedNew = read ? false : null
  if (!('aborted' in o)) obs.aborted = obs.stage === 'confirm' && read && obs.typedNew !== null ? (obs.host === 'codex' ? false : undefined) : null
  return typerStep(obs)
}
const NEW = { session: 'new', transcript: '/n.jsonl' }
const NEWP = { ...idle, session: 'new' }
const BUSYP = { ...idle, status: 'working' }

const wait = (reason) => ({ act: 'wait', reason })
const pause = (code, reason) => ({ act: 'pause', code, reason })
const cyc = (step) => ({ ...step, cycle: true })
const R14 = pause('R14', 'cleared, but the new session did not start doctrine')
const R15 = pause('R15', 'resume typed twice, no reply from the new session')
const R16 = pause('R16', 'auto-cycle stopped: you typed in this pane')
const R17 = (why) => pause('R17', `could not type into the pane: ${why}`)
const LOOKUP = R17('herdr could not read the pane'), BUSY = R17('the session stayed busy'), UNREAD = R17('the transcript could not be read')
const NOSESSION = R17('herdr did not report the new session within 30 s'), NOCOMPOSER = R17('the pane showed no composer within 30 s')
const INACTIVE = { act: 'abort', reason: 'auto-cycle is no longer active' }
const PAUSED = { act: 'abort', reason: 'a paused line was written since the claim' }
const FOCUSED = wait('the pane is focused'), MIDWRITE = wait('the transcript ends in a line still being written')
const CLEARS = { act: 'clear', reason: 'idle, unfocused, the same session, no new entries' }
const RESUMES = { act: 'resume', reason: 'herdr reports the new session, and nothing was typed into it' }
const CONFIRMS = { act: 'confirm', reason: 'the new session took its first turn' }

// ---------------------------------------------------------------- clause 1a2: pausedSinceClaim

// The typer's own half of the claim check: records whose key line 1 is a warned line, then the lines given.
const pr = (...ls) => parseRecord(['- auto-cycle: warned old 60%', ...ls].join('\n')).entries

test('pausedSinceClaim, key line 1: an untagged permission pause, the old session\'s permission pause, the new session\'s idle pause and session lane\'s R10 stop the typer (true); session lane\'s idle, permission and API-error pauses do not (false); an untagged pause at key line 2 does not (false)', () => {
  assert.equal(pausedSinceClaim(pr('- auto-cycle paused: waiting for your permission approval'), 1, ['old', 'new']), true)
  assert.equal(pausedSinceClaim(pr('- auto-cycle paused: waiting for your permission approval [session old]'), 1, ['old', 'new']), true)
  assert.equal(pausedSinceClaim(pr('- auto-cycle paused: session idle, waiting for you [session new]'), 1, ['old', 'new']), true)
  assert.equal(pausedSinceClaim(pr('- auto-cycle paused: could not cycle: handoff not written [session lane]'), 1, ['old', 'new']), true)
  assert.equal(pausedSinceClaim(pr('- auto-cycle paused: session idle, waiting for you [session lane]'), 1, ['old', 'new']), false)
  assert.equal(pausedSinceClaim(pr('- auto-cycle paused: waiting for your permission approval [session lane]'), 1, ['old']), false)
  assert.equal(pausedSinceClaim(pr('- auto-cycle paused: Claude API error: overloaded [session lane]'), 1, ['old']), false)
  assert.equal(pausedSinceClaim(pr('- auto-cycle paused: waiting for your permission approval'), 2, ['old']), false)
})

// ---------------------------------------------------------------- clause 1a to 1e10: typerStep before and around the /clear

test('typerStep, BASE (clear stage, idle, unfocused, the old session, nothing new): clear', () => {
  const r = ts({})
  assert.equal(r.act, 'clear')
  assert.deepStrictEqual(r, CLEARS)
})

test('typerStep, clear stage: another claim held waits on Claude Code and on Codex with an empty composer; no other claim clears (D148)', () => {
  const claude = ts({ otherClaim: true }), codex = ts({ otherClaim: true, host: 'codex', composer: true }), none = ts({ otherClaim: false })
  assert.equal(claude.act, 'wait')
  assert.equal(codex.act, 'wait')
  assert.equal(none.act, 'clear')
  assert.deepStrictEqual(claude, wait('another claim on the pane is held'))
  assert.deepStrictEqual(codex, wait('another claim on the pane is held'))
  assert.deepStrictEqual(none, CLEARS)
})

test('typerStep: auto-cycle not active with a failed pane lookup aborts; a paused line since the claim aborts', () => {
  const off = ts({ active: false, pane: { error: 'x' } }), paused = ts({ pausedSinceClaim: true })
  assert.equal(off.act, 'abort')
  assert.equal(paused.act, 'abort')
  assert.deepStrictEqual(off, INACTIVE)
  assert.deepStrictEqual(paused, PAUSED)
})

test('typerStep: a focused pane waits, a pane whose focus is unknown waits, and in the resume stage with a restore file a focused pane on the new session waits with the cycle flag', () => {
  const focused = ts({ pane: { ...idle, focused: true } }), unknown = ts({ pane: { ...idle, focused: undefined } })
  const resume = ts({ stage: 'resume', restore: NEW, pane: { ...idle, focused: true, session: 'new' } })
  assert.equal(focused.act, 'wait')
  assert.equal(unknown.act, 'wait')
  assert.equal(resume.act, 'wait')
  assert.deepStrictEqual(focused, FOCUSED)
  assert.deepStrictEqual(unknown, FOCUSED)
  assert.deepStrictEqual(resume, cyc(FOCUSED))
})

test('typerStep, clear stage: herdr on session other pauses R16; new entries since the Stop pause R16', () => {
  const other = ts({ pane: { ...idle, session: 'other' } }), grew = ts({ grew: true })
  assert.equal(other.reason, 'auto-cycle stopped: you typed in this pane')
  assert.equal(grew.code, 'R16')
  assert.deepStrictEqual(other, R16)
  assert.deepStrictEqual(grew, R16)
})

test('typerStep, clear stage: working for 10 ms of a 150 ms grace waits; working for 200 ms pauses R17 busy; a failed lookup pauses R17 lookup', () => {
  const early = ts({ pane: BUSYP, notIdle: 10 }), late = ts({ pane: BUSYP, notIdle: 200 }), failed = ts({ pane: { error: true } })
  assert.equal(early.act, 'wait')
  assert.equal(late.reason, 'could not type into the pane: the session stayed busy')
  assert.equal(failed.reason, 'could not type into the pane: herdr could not read the pane')
  assert.deepStrictEqual(early, wait('the session is not ready for input'))
  assert.deepStrictEqual(late, BUSY)
  assert.deepStrictEqual(failed, LOOKUP)
})

test('typerStep, clear stage, working for 200 ms: new entries wait (unfocused on Claude Code and on Codex with an empty composer, focused on Claude Code); no new entries pause R17; new entries on an idle pane pause R16 (S2)', () => {
  const ran = ts({ grew: true, pane: BUSYP, notIdle: 200 }), focused = ts({ grew: true, pane: { ...BUSYP, focused: true }, notIdle: 200 })
  const codex = ts({ host: 'codex', composer: true, grew: true, pane: BUSYP, notIdle: 200 })
  const quiet = ts({ grew: false, pane: BUSYP, notIdle: 200 }), typed = ts({ grew: true })
  assert.equal(ran.act, 'wait')
  assert.equal(focused.act, 'wait')
  assert.equal(codex.act, 'wait')
  assert.equal(quiet.code, 'R17')
  assert.equal(typed.code, 'R16')
  assert.deepStrictEqual(ran, wait('the session ran on after the Stop'))
  assert.deepStrictEqual(focused, FOCUSED)
  assert.deepStrictEqual(codex, wait('the session ran on after the Stop'))
  assert.deepStrictEqual(quiet, BUSY)
  assert.deepStrictEqual(typed, R16)
})

// E10-D28: on Codex a pane read with no composer line waits under the session bound, then pauses R17 naming the
// composer, never R16; a draft on the composer line is R16. [send, overrides, and the whole return for an empty
// composer, a composer absent for 0 ms, for 399 ms and for 400 ms, and a draft]
const SENDS = table('SENDS', [
  ['the /clear', { host: 'codex' }, [CLEARS, wait('the pane shows no composer yet'), wait('the pane shows no composer yet'), NOCOMPOSER, R16]],
  ['the first resume', { host: 'codex', stage: 'resume', waited: T.poll },
    [{ act: 'resume', reason: 'the pane is ready, unfocused and its composer empty after the /clear' }, wait('the pane shows no composer yet'), wait('the pane shows no composer yet'), NOCOMPOSER, R16]],
  ['the retry', { host: 'codex', stage: 'confirm', restore: NEW, pane: NEWP, waited: T.firstTurn, resumes: 1, typedNew: false, sessionWait: T.poll },
    [cyc({ act: 'resume', reason: 'no first turn yet, so the resume line once more' }), cyc(wait('the pane shows no composer yet')), cyc(wait('the pane shows no composer yet')), cyc(NOCOMPOSER), cyc(R16)]],
])

test('Codex typerStep on the /clear, the first resume one poll after the /clear, and the retry (confirm stage, a restore file, herdr on session new, one resume sent, nothing typed, the 300 ms first-turn wait over, one poll beside the restore file): an empty composer sends; no composer line waits at 0 ms and 399 ms of the 400 ms session bound, then pauses R17 naming the composer; a draft pauses R16 (E10-D28)', () => {
  for (const [n, o, [empty, at0, at399, at400, draft]] of rows(SENDS)) {
    const got = [ts({ ...o, composer: true }), ts({ ...o, composer: 'absent', absentFor: 0 }), ts({ ...o, composer: 'absent', absentFor: T.session - 1 }),
      ts({ ...o, composer: 'absent', absentFor: T.session }), ts({ ...o, composer: false })]
    assert.notEqual(got[0].act, 'wait', n)
    assert.equal(got[1].act, 'wait', n)
    assert.equal(got[2].act, 'wait', n)
    assert.equal(got[3].reason, 'could not type into the pane: the pane showed no composer within 30 s', n)
    assert.equal(got[4].code, 'R16', n)
    assert.deepStrictEqual(got, [empty, at0, at399, at400, draft], n)
  }
  assert.equal(R17_WHY.composer, 'the pane showed no composer within 30 s')
  assert.deepStrictEqual(R17_WHY, {
    lookup: 'herdr could not read the pane', busy: 'the session stayed busy', send: 'herdr could not send to the pane',
    transcript: 'the transcript could not be read', session: 'herdr did not report the new session within 30 s',
    composer: 'the pane showed no composer within 30 s', noPane: 'this session is not in a herdr pane',
    hash: 'the working tree could not be hashed', error: 'an unexpected error',
  })
})

// RB1: one observation per agent_status value herdr 0.9.1 reports, plus a missing one. [status, act]
const STATUS = table('STATUS', [['idle', 'clear'], ['done', 'clear'], ['working', 'pause'], ['blocked', 'pause'], ['unknown', 'pause'], [undefined, 'pause']])

test('typerStep, clear stage, not ready for 200 ms: agent_status idle and done clear; working, blocked, unknown and a missing status pause R17 busy; in the resume stage with a restore file, done on the new session resumes with the cycle flag (RB1, SP2)', () => {
  for (const [st, act] of rows(STATUS)) {
    const r = ts({ pane: { ...idle, status: st }, notIdle: 200 })
    assert.equal(r.act, act, String(st))
    if (act === 'pause') assert.equal(r.reason, 'could not type into the pane: the session stayed busy', String(st))
    assert.deepStrictEqual(r, act === 'clear' ? CLEARS : BUSY, String(st))
  }
  const done = ts({ stage: 'resume', restore: NEW, pane: { ...idle, status: 'done', session: 'new' } })
  assert.equal(done.act, 'resume')
  assert.deepStrictEqual(done, cyc(RESUMES))
})

test('typerStep: a reading with no session in the clear stage, and a null session in the resume stage with a restore file, pause R17 lookup, the second with the cycle flag (ST2)', () => {
  const clear = ts({ pane: { ...idle, session: undefined } }), resume = ts({ stage: 'resume', restore: NEW, pane: { ...idle, session: null } })
  assert.equal(clear.reason, 'could not type into the pane: herdr could not read the pane')
  assert.equal(resume.code, 'R17')
  assert.deepStrictEqual(clear, LOOKUP)
  assert.deepStrictEqual(resume, cyc(LOOKUP))
})

test('typedAfter, the Stop at 07:04:08Z: a user entry at 07:04:09Z and an assistant entry at 07:04:08Z are typing (true); an assistant entry at 07:04:07.999Z and a system entry at 07:05:00Z are not (false); a user entry with no time is (true) (K2-R16)', () => {
  const stop = Date.parse('2026-09-24T07:04:08Z')
  assert.equal(typedAfter({ type: 'user', timestamp: '2026-09-24T07:04:09Z' }, stop), true)
  assert.equal(typedAfter({ type: 'assistant', timestamp: '2026-09-24T07:04:08Z' }, stop), true)
  assert.equal(typedAfter({ type: 'assistant', timestamp: '2026-09-24T07:04:07.999Z' }, stop), false)
  assert.equal(typedAfter({ type: 'system', timestamp: '2026-09-24T07:05:00Z' }, stop), false)
  assert.equal(typedAfter({ type: 'user' }, stop), true)
})

test('typerStep, clear stage: auto-cycle not active aborts with a stop file in /w/p and with none; a stop file in /w/p on an active record with a failed lookup pauses R1 (RN3-3, RB4-1)', () => {
  const offStop = ts({ stopRepo: '/w/p', active: false }), off = ts({ stopRepo: null, active: false }), stop = ts({ stopRepo: '/w/p', pane: { error: 'x' } })
  assert.equal(offStop.act, 'abort')
  assert.equal(off.act, 'abort')
  assert.equal(stop.reason, 'stopped by .doctrine/auto-cycle.stop in /w/p')
  assert.deepStrictEqual(offStop, INACTIVE)
  assert.deepStrictEqual(off, INACTIVE)
  assert.deepStrictEqual(stop, pause('R1', 'stopped by .doctrine/auto-cycle.stop in /w/p'))
})

test('typerStep, clear stage: an old transcript that could not be read (grew null) pauses R17 transcript (RB2)', () => {
  const r = ts({ grew: null })
  assert.equal(r.reason, 'could not type into the pane: the transcript could not be read')
  assert.deepStrictEqual(r, UNREAD)
})

// ---------------------------------------------------------------- clause 1f3 to 1f5, 1e7, 1f to 1h: after the /clear

// E8-D28: [name, pane reading] for each reading the sweep crosses, and the names that are no reading.
const PANES = table('PANES', [['old', idle], ['another', NEWP], ['error', { error: true }], ['missing', null], ['no session', { status: 'idle', focused: false }],
  ['empty', { ...idle, session: '' }]])
const NO_READING = table('NO_READING', ['error', 'missing', 'no session', 'empty'])

// E8-D28: every synthetic sweep row's whole answer, written per row class, not computed: [stage, restore file or none,
// pane reading (a no-reading name stands for all four)] -> [whether a row not yet cycled carries the cycle flag, the
// answer at waited 100 and sessionWait 100, 100 and 500, 500 and 100, 500 and 500].
const WR = wait('waiting for the restore file'), WFT = wait('waiting for the first turn'), WOLD = wait('herdr still reports the old session')
const R18OLD = pause('R18', '/clear did not take: session old still running')
const SWEEP = table('SWEEP', {
  'resume none old': [false, [WR, WR, R18OLD, R18OLD]],
  'resume none another': [true, [WR, WR, R14, R14]],
  'resume none no reading': [false, [WR, WR, LOOKUP, LOOKUP]],
  'resume restore old': [true, [WOLD, NOSESSION, WOLD, NOSESSION]],
  'resume restore another': [true, [RESUMES, RESUMES, RESUMES, RESUMES]],
  'resume restore no reading': [true, [LOOKUP, LOOKUP, LOOKUP, LOOKUP]],
  'confirm none old': [false, [WFT, WFT, WOLD, NOSESSION]],
  'confirm none another': [true, [WFT, WFT, R16, R16]],
  'confirm none no reading': [false, [WFT, WFT, LOOKUP, LOOKUP]],
  'confirm restore old': [true, [WFT, WFT, WOLD, NOSESSION]],
  'confirm restore another': [true, [WFT, WFT, RESUMES, RESUMES]],
  'confirm restore no reading': [true, [WFT, WFT, LOOKUP, LOOKUP]],
})
// The synthetic row's whole answer from SWEEP: its row class, its waited and sessionWait column, and the cycle flag.
const sweepWant = ({ stage, restore, pname, waited, sessionWait, cycled }) => {
  const key = `${stage} ${restore ? 'restore' : 'none'} ${NO_READING.includes(pname) ? 'no reading' : pname}`
  assert.ok(SWEEP[key], `SWEEP has no row class ${key}`)
  const [flag, answers] = SWEEP[key], answer = answers[(waited === 500 ? 2 : 0) + (sessionWait === 500 ? 1 : 0)]
  return flag && !cycled ? cyc(answer) : answer
}

// E8-D28: the production-shaped rows, each with its whole answer per pane reading class, written as data: [stage,
// restore file or none, resumes sent, waited, sessionWait, cycled, { old, another, 'no reading' }]. The pane readings
// are those the loop passes: herdr naming the old session, the new session (the restore file's), or failing, naming no
// session (undefined, as the loop reads a reply without one) or an empty one.
const PROD_PANES = table('PROD_PANES', [['old', idle], ['another', NEWP], ['error', { error: true }],
  ['no session', { status: 'idle', focused: false, session: undefined }], ['empty', { ...idle, session: '' }]])
const PROD = table('PROD', [
  ['resume', null, 0, 100, 0, false, { old: WR, another: cyc(WR), 'no reading': WR }],
  ['resume', null, 0, 100, 0, true, { old: WR, another: WR, 'no reading': WR }],
  ['resume', null, 0, 400, 0, false, { old: R18OLD, another: cyc(R14), 'no reading': LOOKUP }],
  ['resume', null, 0, 400, 0, true, { old: R18OLD, another: R14, 'no reading': LOOKUP }],
  ['resume', NEW, 0, 100, 0, false, { old: cyc(WOLD), another: cyc(RESUMES), 'no reading': cyc(LOOKUP) }],
  ['resume', NEW, 0, 400, 0, false, { old: cyc(WOLD), another: cyc(RESUMES), 'no reading': cyc(LOOKUP) }],
  ['resume', NEW, 0, 100, 0, true, { old: WOLD, another: RESUMES, 'no reading': LOOKUP }],
  ['resume', NEW, 0, 100, 100, true, { old: WOLD, another: RESUMES, 'no reading': LOOKUP }],
  ['resume', NEW, 0, 400, 0, true, { old: WOLD, another: RESUMES, 'no reading': LOOKUP }],
  ['resume', NEW, 0, 500, 100, true, { old: WOLD, another: RESUMES, 'no reading': LOOKUP }],
  ['resume', NEW, 0, 500, 500, true, { old: NOSESSION, another: RESUMES, 'no reading': LOOKUP }],
  ['confirm', NEW, 1, 100, 100, true, { old: WFT, another: WFT, 'no reading': WFT }],
  ['confirm', NEW, 1, 100, 500, true, { old: WFT, another: WFT, 'no reading': WFT }],
  ['confirm', NEW, 1, 500, 500, true, { old: NOSESSION, another: RESUMES, 'no reading': LOOKUP }],
  ['confirm', NEW, 2, 100, 400, true, { old: WFT, another: WFT, 'no reading': WFT }],
  ['confirm', NEW, 2, 100, 500, true, { old: WFT, another: WFT, 'no reading': WFT }],
  ['confirm', NEW, 2, 300, 600, true, { old: R15, another: R15, 'no reading': R15 }],
])

// The three property checks of old clause 1f3 on one sweep row: (a) the cycle flag, (b) where R14 and R18 may fall,
// (c) a reading naming no session.
const sweepChecks = (bad, { stage, restore, pname, waited, cycled }, r, tag) => {
  const took = Boolean(restore) || pname === 'another'
  if (Boolean(r.cycle) !== (took && !cycled)) bad.push(`(a) ${tag}`)
  if (r.code === 'R14' && pname !== 'another') bad.push(`(b) ${tag}`)
  if (r.code === 'R18' && pname !== 'old') bad.push(`(b) ${tag}`)
  if (rows(NO_READING).includes(pname) && r.code === 'R16') bad.push(`(c) ${tag}`)
  if (NO_READING.includes(pname) && stage === 'resume' && !restore && waited >= T.restore && r.reason !== 'could not type into the pane: herdr could not read the pane') bad.push(`(c) ${tag}`)
}
// Every sweep row: stage, restore file or none, six pane readings, waited 100 or 500, sessionWait 100 or 500, cycled.
const sweepRows = () => {
  const out = []
  for (const stage of ['resume', 'confirm']) for (const restore of [null, NEW]) for (const [pname, pane] of rows(PANES))
    for (const waited of [100, 500]) for (const sessionWait of [100, 500]) for (const cycled of [false, true]) out.push({ stage, restore, pname, pane, waited, sessionWait, cycled })
  return out
}

test('typerStep over the 192 synthetic rows of old clause 1f3 (stage, restore file or none, six pane readings, waited 100 or 500, sessionWait 100 or 500, cycled or not, one resume sent, typedNew false on every row): the cycle flag exactly when a restore file or herdr names another session and not yet cycled; R14 only on another session, R18 only on the old one; no reading never R16, and R17 lookup in the resume stage with no restore file at 500 ms; each return whole as SWEEP has it for its row class (E8-D28, RT2-B1)', () => {
  const classBad = [], got = [], want = []
  let classCount = 0
  for (const row of sweepRows()) {
    classCount++
    const { stage, restore, pane, waited, sessionWait, cycled } = row
    const r = ts({ stage, restore, pane, waited, sessionWait, cycled, resumes: 1, typedNew: false })
    const tag = `${stage} restore=${Boolean(restore)} pane=${row.pname} waited=${waited} sessionWait=${sessionWait} cycled=${cycled}`
    sweepChecks(classBad, row, r, `${tag}: ${JSON.stringify(r)}`)
    got.push(r)
    want.push(sweepWant(row))
    if (!isDeepStrictEqual(r, want.at(-1))) classBad.push(`(whole) ${tag}: ${JSON.stringify(r)}`)
  }
  assert.equal(classCount, 192)
  assert.deepStrictEqual(classBad, [])
  assert.deepStrictEqual(got, want)
})

test('typerStep over the production-shaped rows after the /clear (resume stage, no resume sent: no restore file at waited 100 or 400 with sessionWait 0, cycled or not; a restore file at waited 100 or 400, sessionWait 0 not yet cycled, or cycled with sessionWait 0 at waited 100 or 400, 100 at waited 100 or 500, or 500 at waited 500; confirm stage, a restore file, cycled: one resume sent at waited 100 with sessionWait 100 or 500, or waited 500 with sessionWait 500; two resumes sent at waited 100 with sessionWait 400 or 500, or waited 300 with sessionWait 600; each over five pane readings, the old session, the new one, a failed reading, no session and an empty one; the new transcript read with nothing typed where a restore file names it and unread where none does): each return whole as PROD has it for its row and pane reading, and the same cycle flag, R14, R18 and no-reading properties as the synthetic rows (E8-D28, RT2-B1)', () => {
  const classBad = [], got = [], want = []
  for (const [stage, restore, resumes, waited, sessionWait, cycled, answers] of rows(PROD)) {
    for (const [pname, pane] of rows(PROD_PANES)) {
      const r = ts({ stage, restore, pane, waited, sessionWait, cycled, resumes })
      const tag = `${stage} restore=${Boolean(restore)} resumes=${resumes} pane=${pname} waited=${waited} sessionWait=${sessionWait} cycled=${cycled}`
      sweepChecks(classBad, { stage, restore, pname, waited, cycled }, r, `${tag}: ${JSON.stringify(r)}`)
      got.push(r)
      want.push(answers[NO_READING.includes(pname) ? 'no reading' : pname])
      if (!isDeepStrictEqual(r, want.at(-1))) classBad.push(`(whole) ${tag}: ${JSON.stringify(r)}`)
    }
  }
  assert.deepStrictEqual(classBad, [])
  assert.deepStrictEqual(got, want)
})

test('typerStep sets no cycle flag: clear stage with herdr on another session (R16), BASE (clear), and in the resume stage with a restore file, auto-cycle not active or a paused line since the claim (abort)', () => {
  const other = ts({ pane: NEWP }), base = ts({}), off = ts({ stage: 'resume', restore: NEW, active: false }), paused = ts({ stage: 'resume', restore: NEW, pausedSinceClaim: true })
  assert.ok(!other.cycle)
  assert.ok(!base.cycle)
  assert.ok(!off.cycle)
  assert.ok(!paused.cycle)
  assert.deepStrictEqual(other, R16)
  assert.deepStrictEqual(base, CLEARS)
  assert.deepStrictEqual(off, INACTIVE)
  assert.deepStrictEqual(paused, PAUSED)
})

// E8-D28: pane readings that name no session, for the resume stage with no restore file at 500 ms.
const NO_SESSION_PANES = table('NO_SESSION_PANES', [{ error: true }, null, { status: 'idle', focused: false }])

test('typerStep, resume stage, no restore file at 500 ms: a failed, missing or session-less pane reading pauses R17 lookup, never R14 (E8-D28)', () => {
  for (const pane of rows(NO_SESSION_PANES)) {
    const r = ts({ stage: 'resume', waited: 500, pane })
    assert.equal(r.reason, 'could not type into the pane: herdr could not read the pane', JSON.stringify(pane))
    assert.deepStrictEqual(r, LOOKUP, JSON.stringify(pane))
  }
})

test('typerStep, clear stage: herdr reporting an empty session string pauses R17 lookup, never R16 (ST2, RT2-B1)', () => {
  const r = ts({ pane: { ...idle, session: '' } })
  assert.equal(r.reason, 'could not type into the pane: herdr could not read the pane')
  assert.deepStrictEqual(r, LOOKUP)
})

test('typerStep, resume stage, no restore file, herdr on session new: at 100 ms waits, at 500 ms pauses R14, both with the cycle flag', () => {
  const early = ts({ stage: 'resume', waited: 100, pane: NEWP }), late = ts({ stage: 'resume', waited: 500, pane: NEWP })
  assert.equal(early.act, 'wait')
  assert.equal(late.reason, 'cleared, but the new session did not start doctrine')
  assert.deepStrictEqual(early, cyc(wait('waiting for the restore file')))
  assert.deepStrictEqual(late, cyc(R14))
})

test('typerStep, resume stage, no restore file, herdr on the old session: at 100 ms waits, at 500 ms pauses R18 naming session old (E8-D28)', () => {
  const early = ts({ stage: 'resume', waited: 100 }), late = ts({ stage: 'resume', waited: 500 })
  assert.equal(early.act, 'wait')
  assert.equal(late.code, 'R18')
  assert.equal(late.reason, '/clear did not take: session old still running')
  assert.deepStrictEqual(early, wait('waiting for the restore file'))
  assert.deepStrictEqual(late, pause('R18', '/clear did not take: session old still running'))
})

test('typerStep, resume stage with a restore file, each with the cycle flag: herdr on the old session at sessionWait 100 ms waits, at 500 ms pauses R17 naming the 30 s; herdr on session new resumes; on session third pauses R16', () => {
  const early = ts({ stage: 'resume', restore: NEW, sessionWait: 100 }), late = ts({ stage: 'resume', restore: NEW, sessionWait: 500 })
  const fresh = ts({ stage: 'resume', restore: NEW, pane: { ...idle, session: 'new' } }), third = ts({ stage: 'resume', restore: NEW, pane: { ...idle, session: 'third' } })
  assert.equal(early.act, 'wait')
  assert.equal(late.reason, 'could not type into the pane: herdr did not report the new session within 30 s')
  assert.equal(fresh.act, 'resume')
  assert.equal(third.code, 'R16')
  assert.deepStrictEqual(early, cyc(wait('herdr still reports the old session')))
  assert.deepStrictEqual(late, cyc(NOSESSION))
  assert.deepStrictEqual(fresh, cyc(RESUMES))
  assert.deepStrictEqual(third, cyc(R16))
})

test('typerStep, confirm stage with a restore file and one resume sent, each with the cycle flag: a first turn confirms; none at 100 ms waits; none at 400 ms on session new resumes; with two resumes sent pauses R15', () => {
  const first = ts({ stage: 'confirm', restore: NEW, firstTurn: true, resumes: 1 }), early = ts({ stage: 'confirm', restore: NEW, waited: 100, resumes: 1 })
  const again = ts({ stage: 'confirm', restore: NEW, waited: 400, resumes: 1, pane: { ...idle, session: 'new' } })
  const twice = ts({ stage: 'confirm', restore: NEW, waited: 400, resumes: 2, pane: { ...idle, session: 'new' } })
  assert.equal(first.act, 'confirm')
  assert.equal(early.act, 'wait')
  assert.equal(again.act, 'resume')
  assert.equal(twice.reason, 'resume typed twice, no reply from the new session')
  assert.deepStrictEqual(first, cyc(CONFIRMS))
  assert.deepStrictEqual(early, cyc(wait('waiting for the first turn')))
  assert.deepStrictEqual(again, cyc(RESUMES))
  assert.deepStrictEqual(twice, cyc(R15))
})

// ---------------------------------------------------------------- clause 1j6, 1j to 1j4: what the user typed

// DP-1: what /clear itself writes into the new session's transcript (read from real host transcripts, Claude Code
// 2.1.27x to 2.1.280): a meta user caveat, a user entry carrying the /clear command, a system local_command entry.
const CLEAR_ENTRIES = table('CLEAR_ENTRIES', [
  { type: 'user', isMeta: true, message: { role: 'user', content: '<local-command-caveat>Caveat: The messages below were generated by the user while running local commands.</local-command-caveat>' } },
  { type: 'user', message: { role: 'user', content: '<command-name>/clear</command-name>\n            <command-message>clear</command-message>\n            <command-args></command-args>' } },
  { type: 'system', subtype: 'local_command', content: '<local-command-stdout></local-command-stdout>' },
])
// E8-R32: the typer's resume command entry as Claude Code writes it, and the same tags around another name or arguments.
const ownCmd = { type: 'user', message: { role: 'user', content: '<command-message>doctrine:doctrine-resume</command-message>\n<command-name>/doctrine:doctrine-resume</command-name>\n<command-args>(typed by doctrine auto-cycle, not a ruling)</command-args>' } }
const cmdWith = (name, args) => ({ type: 'user', message: { role: 'user', content: `<command-message>${name.slice(1)}</command-message>\n<command-name>${name}</command-name>\n<command-args>${args}</command-args>` } })

test('userTyped: the typer\'s own /doctrine:doctrine-resume entry is not typing (false); that command with args "go" or none, /grill-me with the typer\'s args, the bare old resume line, and the own entry with text after it are (true) (E8-R32, K1-D3b)', () => {
  assert.equal(userTyped(ownCmd), false)
  assert.equal(userTyped(cmdWith('/doctrine:doctrine-resume', 'go')), true)
  assert.equal(userTyped(cmdWith('/doctrine:doctrine-resume', '')), true)
  assert.equal(userTyped(cmdWith('/grill-me', '(typed by doctrine auto-cycle, not a ruling)')), true)
  assert.equal(userTyped({ type: 'user', message: { content: 'resume (typed by doctrine auto-cycle, not a ruling)' } }), true)
  assert.equal(userTyped({ type: 'user', message: { content: `${ownCmd.message.content} and more` } }), true)
})

test('userTyped: each of /clear\'s three entries, the typer\'s resume command entry, a tool result and an assistant entry are not typing (false); a prompt as a string and as text parts are (true) (DP-1)', () => {
  for (const e of rows(CLEAR_ENTRIES)) assert.equal(userTyped(e), false, JSON.stringify(e))
  assert.equal(userTyped(ownCmd), false)
  assert.equal(userTyped({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'x' }] } }), false)
  assert.equal(userTyped({ type: 'assistant', message: { content: 'hi' } }), false)
  assert.equal(userTyped({ type: 'user', message: { content: 'what does foo.js do?' } }), true)
  assert.equal(userTyped({ type: 'user', message: { content: [{ type: 'text', text: 'and bar?' }] } }), true)
})

test('typerStep after the /clear with a restore file, each with the cycle flag: resume stage on session new, typed pauses R16, nothing typed resumes, unreadable waits at 100 ms and pauses R17 transcript at 500 ms; confirm stage with one resume sent, a first turn after typing pauses R16, and on session new, unreadable at 400 ms pauses R17 transcript, nothing typed at 400 ms resumes (DP-1)', () => {
  const typed = ts({ stage: 'resume', restore: NEW, pane: NEWP, typedNew: true }), clean = ts({ stage: 'resume', restore: NEW, pane: NEWP, typedNew: false })
  const unread = ts({ stage: 'resume', restore: NEW, pane: NEWP, typedNew: null, sessionWait: 100 })
  const unreadLate = ts({ stage: 'resume', restore: NEW, pane: NEWP, typedNew: null, sessionWait: 500 })
  const confirmTyped = ts({ stage: 'confirm', restore: NEW, firstTurn: true, typedNew: true, resumes: 1 })
  const confirmUnread = ts({ stage: 'confirm', restore: NEW, typedNew: null, waited: 400, resumes: 1, pane: NEWP })
  const confirmClean = ts({ stage: 'confirm', restore: NEW, typedNew: false, waited: 400, resumes: 1, pane: NEWP })
  assert.equal(typed.code, 'R16')
  assert.equal(clean.act, 'resume')
  assert.equal(unread.act, 'wait')
  assert.equal(unreadLate.reason, 'could not type into the pane: the transcript could not be read')
  assert.equal(confirmTyped.code, 'R16')
  assert.equal(confirmUnread.reason, 'could not type into the pane: the transcript could not be read')
  assert.equal(confirmClean.act, 'resume')
  assert.deepStrictEqual(typed, cyc(R16))
  assert.deepStrictEqual(clean, cyc(RESUMES))
  assert.deepStrictEqual(unread, cyc(wait('the new transcript could not be read yet')))
  assert.deepStrictEqual(unreadLate, cyc(UNREAD))
  assert.deepStrictEqual(confirmTyped, cyc(R16))
  assert.deepStrictEqual(confirmUnread, cyc(UNREAD))
  assert.deepStrictEqual(confirmClean, cyc(RESUMES))
})

// RB6-1: a user line cut off before its end, with no newline.
const PART = '{"type":"user","message":{"content":"stop, I am taking over"'

test('transcriptEntries with no host argument, as the old clause 1j3 called it: the same answer as host claude on each of its five texts', () => {
  for (const t of ['{"type":"user"}\n\n{"type":"assistant"}\n', `{"type":"system"}\n${PART}`, `{"type":"system"}\n${PART}\n{"type":"assistant"}\n`, '{"type":"user"}', '']) {
    assert.deepStrictEqual(transcriptEntries(t), transcriptEntries(t, 'claude'), JSON.stringify(t))
  }
})

test('transcriptEntries on Claude Code (host claude, as the typer passes it): two lines and a blank are two entries, not partial; a system line then a cut line is one entry, partial; a cut line before a last line is null; one line with no newline is not partial; empty text is no entries (RB6-1)', () => {
  const two = transcriptEntries('{"type":"user"}\n\n{"type":"assistant"}\n', 'claude'), cut = transcriptEntries(`{"type":"system"}\n${PART}`, 'claude')
  const damaged = transcriptEntries(`{"type":"system"}\n${PART}\n{"type":"assistant"}\n`, 'claude'), one = transcriptEntries('{"type":"user"}', 'claude'), empty = transcriptEntries('', 'claude')
  assert.equal(two?.entries.length, 2)
  assert.equal(two.partial, false)
  assert.equal(cut?.partial, true)
  assert.equal(cut.entries.length, 1)
  assert.equal(damaged, null)
  assert.equal(one?.partial, false)
  assert.equal(empty?.entries.length, 0)
  assert.deepStrictEqual(two, { entries: [{ type: 'user' }, { type: 'assistant' }], partial: false })
  assert.deepStrictEqual(cut, { entries: [{ type: 'system' }], partial: true })
  assert.deepStrictEqual(one, { entries: [{ type: 'user' }], partial: false })
  assert.deepStrictEqual(empty, { entries: [], partial: false })
})

test('typerStep: a line mid-write for 0 ms and 100 ms of a 150 ms grace waits, for 500 ms pauses R17 transcript; in the resume stage with a restore file on session new, mid-write for 40 ms waits with the cycle flag; midWrite null clears (RB6-1)', () => {
  const at0 = ts({ midWrite: 0 }), at100 = ts({ midWrite: 100 }), at500 = ts({ midWrite: 500 })
  const resume = ts({ stage: 'resume', restore: NEW, pane: NEWP, typedNew: false, midWrite: 40 }), none = ts({ midWrite: null })
  assert.equal(at0.act, 'wait')
  assert.equal(at100.act, 'wait')
  assert.equal(at500.reason, 'could not type into the pane: the transcript could not be read')
  assert.equal(resume.act, 'wait')
  assert.equal(none.act, 'clear')
  assert.deepStrictEqual(at0, MIDWRITE)
  assert.deepStrictEqual(at100, MIDWRITE)
  assert.deepStrictEqual(at500, UNREAD)
  assert.deepStrictEqual(resume, cyc(MIDWRITE))
  assert.deepStrictEqual(none, CLEARS)
})

test('TYPER_TIMES is 1 s poll, 10 s idle, 60 s restore, 30 s session, 2 min first turn; RESUME_LINE is the doctrine-resume command with the auto-cycle marker (E8-R32)', () => {
  assert.equal(TYPER_TIMES.session, 30000)
  assert.equal(TYPER_TIMES.firstTurn, 120000)
  assert.equal(RESUME_LINE, '/doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)')
  assert.deepStrictEqual(TYPER_TIMES, { poll: 1000, idle: 10000, restore: 60000, session: 30000, firstTurn: 120000 })
})

// ---------------------------------------------------------------- the rest of what the typer's loop imports

// A record as the typer reads it each poll: autoCycleActive(parseRecord(text).entries, false).
const active = (...ls) => autoCycleActive(parseRecord(['# record', ...ls, ''].join('\n')).entries, false)

test('autoCycleActive as the typer asks it (stop file false): State Open or Blocked with the last on/off line on is active (true); that line off, State Exited, or no on/off line is not (false)', () => {
  assert.deepStrictEqual(active('- State: Open', '- auto-cycle: on cap 10 tier 60%'), true)
  assert.deepStrictEqual(active('- State: Blocked on a question', '- auto-cycle: on cap 10 tier 60%'), true)
  assert.deepStrictEqual(active('- State: Open', '- auto-cycle: on cap 10 tier 60%', '- auto-cycle: off'), false)
  assert.deepStrictEqual(active('- State: Open', '- auto-cycle: on cap 10 tier 60%', '- State: Exited.'), false)
  assert.deepStrictEqual(active('- State: Open'), false)
})

// The typer's repos: the session's project, then the record's repo (repoOf), looked up through existsSync. Here an
// existsSync stand-in over a fixed set of paths: /w/p and /w/track are repos (a .git each).
const exists = (have) => (p) => have.includes(p)
const repos = (project, record, have) => stopFileRepo([project, repoOf(record, exists(have))], exists(have))
const GITS = ['/w/p/.git', '/w/track/.git']

test('stopFileRepo as the typer calls it, project /w/p: the record in /w/track with the stop file in /w/track is /w/track; with the stop file in both, /w/p; the record in /w/p with the stop file there, /w/p; no stop file, or one in a folder that is neither repo, null; no project and the stop file in the record\'s repo, /w/track', () => {
  const rec = '/w/track/.doctrine/records/r.md', own = '/w/p/.doctrine/records/r.md'
  assert.deepStrictEqual(repos('/w/p', rec, [...GITS, '/w/track/.doctrine/auto-cycle.stop']), '/w/track')
  assert.deepStrictEqual(repos('/w/p', rec, [...GITS, '/w/p/.doctrine/auto-cycle.stop', '/w/track/.doctrine/auto-cycle.stop']), '/w/p')
  assert.deepStrictEqual(repos('/w/p', own, [...GITS, '/w/p/.doctrine/auto-cycle.stop']), '/w/p')
  assert.deepStrictEqual(repos('/w/p', rec, GITS), null)
  assert.deepStrictEqual(repos('/w/p', rec, [...GITS, '/w/other/.doctrine/auto-cycle.stop']), null)
  assert.deepStrictEqual(repos(undefined, rec, [...GITS, '/w/track/.doctrine/auto-cycle.stop']), '/w/track')
})

test('pauseReason for the typer\'s own pauses: R17 with R17_WHY.send names the failed send, R17 with R17_WHY.error an unexpected error; READY_STATUSES is idle and done', () => {
  assert.deepStrictEqual(pauseReason('R17', R17_WHY.send), 'could not type into the pane: herdr could not send to the pane')
  assert.deepStrictEqual(pauseReason('R17', R17_WHY.error), 'could not type into the pane: an unexpected error')
  assert.deepStrictEqual(READY_STATUSES, ['idle', 'done'])
})

// A rollout as the typer reads it from byte 0: its lines, each ending in a newline.
const rollout = (lines) => lines.join('\n') + '\n'

test('composerIdle on codex-cli 0.160.0 pane reads: the blank read is absent, the pane before the /clear and the cleared pane are an empty composer (true), the draft pane is not (false), a failed read (null) is null', () => {
  assert.deepStrictEqual(composerIdle(F.PANE_0160_BLANK), 'absent')
  assert.deepStrictEqual(composerIdle(F.PANE_0160_BEFORE), true)
  assert.deepStrictEqual(composerIdle(F.PANE_0160_CLEARED), true)
  assert.deepStrictEqual(composerIdle(F.PANE_0160_DRAFT), false)
  assert.deepStrictEqual(composerIdle(null), null)
})

test('codexAborted on real rollouts: the resume turn interrupted (RESUME_ABORTED) is true, a turn that completed (TUI_TURN) is false, a rollout not read (null) is null', () => {
  assert.deepStrictEqual(codexAborted(rollout(F.RESUME_ABORTED)), true)
  assert.deepStrictEqual(codexAborted(rollout(F.TUI_TURN)), false)
  assert.deepStrictEqual(codexAborted(null), null)
})

test('transcriptEntries on Codex, the interrupted resume rollout (RESUME_ABORTED): one entry, the resume line as a meta user message, not partial', () => {
  assert.deepStrictEqual(transcriptEntries(rollout(F.RESUME_ABORTED), 'codex'), {
    entries: [{ type: 'user', timestamp: '2026-09-28T19:00:28.459Z', message: { content: [{ type: 'text', text: '$doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)' }] }, isMeta: true }],
    partial: false,
  })
})

test('fixture: RESUME_ABORTED holds a turn_aborted event and TUI_TURN none; the blank read has no › line, the last › line before the /clear and after it is the placeholder and of the draft pane the draft', () => {
  const aborted = (lines) => lines.some((l) => JSON.parse(l).payload?.type === 'turn_aborted')
  const last = (t) => t.split('\n').findLast((l) => l.startsWith('›'))
  assert.equal(aborted(F.RESUME_ABORTED), true)
  assert.equal(aborted(F.TUI_TURN), false)
  assert.equal(last(F.PANE_0160_BLANK), undefined)
  assert.equal(last(F.PANE_0160_BEFORE), '› Ask Codex to do anything')
  assert.equal(last(F.PANE_0160_CLEARED), '› Ask Codex to do anything')
  assert.equal(last(F.PANE_0160_DRAFT), '› draft text typed after clear, not')
})

// ---------------------------------------------------------------- clause 1k: the prompt gate's decision (S1a)

// Claude Code 2.1.288 UserPromptSubmit payloads, verbatim from doctrine-skills-project/.doctrine/records/e10-clear/
// probe-ups/hooklog.jsonl: line 27, a prompt typed in session 6b0cfa50; line 42, the resume line as the first prompt in
// d60053b3, the session SessionStart(clear) started at the /clear that ended 6b0cfa50.
const CC_UPS_PLAIN = {"session_id":"6b0cfa50-71fd-4829-a1de-6bc495ab318a","transcript_path":"/tmp/claude-1000/e10c-ups/claude-cfg/projects/-tmp-claude-1000-e10c-ups-proj/6b0cfa50-71fd-4829-a1de-6bc495ab318a.jsonl","cwd":"/tmp/claude-1000/e10c-ups/proj","scratchpad_dir":"/tmp/claude-1000/e10c-ups/cases/cc/tmp/claude-1000/-tmp-claude-1000-e10c-ups-proj/6b0cfa50-71fd-4829-a1de-6bc495ab318a/scratchpad","prompt_id":"d76f75ca-b16b-41ec-8b98-7760975aa5d9","permission_mode":"default","hook_event_name":"UserPromptSubmit","prompt":"Reply with the single word ok. probe-cc-a0"}
const CC_UPS_RESUME = {"session_id":"d60053b3-a67b-42da-8146-6b0f96a2ba3b","transcript_path":"/tmp/claude-1000/e10c-ups/claude-cfg/projects/-tmp-claude-1000-e10c-ups-proj/d60053b3-a67b-42da-8146-6b0f96a2ba3b.jsonl","cwd":"/tmp/claude-1000/e10c-ups/proj","scratchpad_dir":"/tmp/claude-1000/e10c-ups/cases/cc/tmp/claude-1000/-tmp-claude-1000-e10c-ups-proj/d60053b3-a67b-42da-8146-6b0f96a2ba3b/scratchpad","prompt_id":"d248ac44-18dd-4670-b6ef-a0033b28356d","permission_mode":"default","hook_event_name":"UserPromptSubmit","prompt":"/doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)"}
// Each host's pair: the session before the /clear (the plain prompt's), the session the /clear started (the resume's).
const HOSTS = table('HOSTS', [['claude', CC_UPS_PLAIN, CC_UPS_RESUME], ['codex', F.UPS_PLAIN_0160, F.UPS_RESUME_0160]])
const pg = (payload, more = {}) => promptGate({ prompt: payload.prompt, session: payload.session_id, pane: 'w1:p1', restored: null, ...more })
const blocked = (why) => ({ act: 'block', reason: `doctrine auto-cycle: not sent, ${why}` })
const NOT_STARTED = blocked('no session was started in this pane by the auto-cycle\'s /clear')

test('promptGate in pane w1:p1 on both hosts\' captured payloads: the marked resume passes in the session the restore file names; marked in the old session (no restore file, or one naming the new session), with no restore file, another session\'s, no pane or no session blocks naming the auto-cycle; the unmarked prompt passes with no restore file or no pane; the marker mid-text with no restore file blocks (S1a)', () => {
  for (const [host, plain, resume] of rows(HOSTS)) {
    const oldId = plain.session_id, newId = resume.session_id
    const want = [
      ['marked, fresh session named by the restore file', pg(resume, { restored: newId }), 'pass', { act: 'pass', reason: 'the session the auto-cycle\'s /clear started' }],
      ['marked, in the old session', pg({ ...resume, session_id: oldId }, { restored: null }), 'block', NOT_STARTED],
      ['marked, in the old session, the restore file naming the new one', pg({ ...resume, session_id: oldId }, { restored: newId }), 'block', blocked(`the auto-cycle's /clear started session ${newId} in this pane, not this one`)],
      ['marked, no restore file', pg(resume, { restored: null }), 'block', NOT_STARTED],
      ['marked, another session\'s restore file', pg(resume, { restored: oldId }), 'block', blocked(`the auto-cycle's /clear started session ${oldId} in this pane, not this one`)],
      ['marked, no pane', pg(resume, { restored: newId, pane: null }), 'block', blocked('this session has no herdr pane')],
      ['marked, no session id', pg({ ...resume, session_id: undefined }, { restored: undefined }), 'block', blocked('the prompt names no session')],
      ['unmarked, no restore file', pg(plain), 'pass', { act: 'pass', reason: 'not a line the auto-cycle typed' }],
      ['unmarked, no pane', pg(plain, { pane: null }), 'pass', { act: 'pass', reason: 'not a line the auto-cycle typed' }],
      ['marked mid-text', pg({ ...plain, prompt: `please ${resume.prompt.split(' ').slice(1).join(' ')} now` }), 'block', NOT_STARTED],
    ]
    for (const [what, got, act, whole] of want) {
      assert.equal(got?.act, act, `${host} ${what}`)
      if (act === 'block') assert.match(got.reason, /auto-cycle/, `${host} ${what}`)
      assert.deepStrictEqual(got, whole, `${host} ${what}`)
    }
  }
})

test('without the gate: on each host the resume payload\'s prompt is a string carrying the marker, the plain prompt does not carry it, their sessions differ, and both are UserPromptSubmit', () => {
  for (const [host, plain, resume] of rows(HOSTS)) {
    assert.equal(typeof resume.prompt, 'string', host)
    assert.ok(resume.prompt.includes('(typed by doctrine auto-cycle, not a ruling)'), host)
    assert.ok(!plain.prompt.includes('typed by doctrine auto-cycle'), host)
    assert.notEqual(resume.session_id, plain.session_id, host)
    assert.equal(resume.hook_event_name, 'UserPromptSubmit', host)
    assert.equal(plain.hook_event_name, 'UserPromptSubmit', host)
  }
})
