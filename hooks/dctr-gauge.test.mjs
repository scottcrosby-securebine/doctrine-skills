// node:test suite, in process, over these names hooks/dctr-gauge.mjs imports: gaugeSkip, readUsage, resolveTier,
// gaugeStep, gaugeContext and HANDOFF_COST_TOKENS from dctr-usage.mjs and lastOnOffEntry from dctr-pauses.mjs (over
// parseRecord from dctr-record.mjs), and over GAUGE_MAX, gaugeContext's limit, which the gauge does not import; on
// hand-built transcripts and tiers, each readUsage and gaugeStep case called both as the gauge calls it and with the
// default arguments the deleted selftest used; the class check that pins hub step 5's
// warning sentence and the warning's key phrases; and the proofs that the transcript and hub fixtures carry what those
// tests rest on, without calling the gauge. It is the port of the deleted hooks/dctr-gauge.selftest.mjs's clause 1 and its clause 3
// proofs that need no hook run, each old clause's conjuncts asserted one by one in its order. No process is spawned and
// no file is written; the one file read is the hub's SKILL.md. Every module-scope table, emptied, trips a test. Titles
// name the cases each test runs and the outcome it asserts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { gaugeSkip, readUsage, resolveTier, gaugeStep, gaugeContext, GAUGE_MAX, HANDOFF_COST_TOKENS } from './dctr-usage.mjs'
import { lastOnOffEntry } from './dctr-pauses.mjs'
import { parseRecord } from './dctr-record.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the table is empty'); return r }

// ---------------------------------------------------------------- transcript fixtures, in the probed shape

// Copied verbatim from the deleted hooks/dctr-gauge.selftest.mjs and built in its order, so each timestamp is the one its old clause read.
let seq = 0
const entry = (used, { uuid = `u${++seq}`, side = false, apiError = false } = {}) => JSON.stringify({
  parentUuid: null, isSidechain: side, type: 'assistant', uuid, timestamp: `2026-09-23T12:00:${String(seq % 60).padStart(2, '0')}.000Z`,
  ...(apiError ? { isApiErrorMessage: true } : {}),
  message: { id: 'msg_1', role: 'assistant', usage: { input_tokens: used === 0 ? 0 : 2, cache_creation_input_tokens: used === 0 ? 0 : 1000, cache_read_input_tokens: used === 0 ? 0 : used - 1002, output_tokens: 10 } },
})
const user = () => JSON.stringify({ type: 'user', uuid: `u${++seq}`, isSidechain: false, message: { role: 'user', content: 'x' } })
const lines = (...ls) => ls.join('\n') + '\n'

const REPEAT = lines(user(), entry(50000, { uuid: 'r1' }), entry(50000, { uuid: 'r2' }), entry(50000, { uuid: 'r3' }))
const APIERR = lines(entry(70000, { uuid: 'real' }), user(), entry(90000, { uuid: 'err', apiError: true }))
const APIERR0 = lines(entry(70000, { uuid: 'real-z' }), user(), entry(0, { uuid: 'err-z', apiError: true }))
const ZERO = lines(entry(70000, { uuid: 'real0' }), entry(0, { uuid: 'zero' }))
const SIDE = lines(entry(30000, { uuid: 'main' }), entry(90000, { uuid: 'side', side: true }))
const TRUNC = lines(user(), entry(60000, { uuid: 't1' }).slice(0, 80))
const TRUNC_AFTER_GOOD = lines(entry(40000, { uuid: 'good' }), entry(60000, { uuid: 't2' }).slice(0, 80))

// Each fixture line parsed, null for a line that does not parse; and an entry's three input counts summed.
const parsed = (t) => t.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) } catch (e) { if (!(e instanceof SyntaxError)) throw e; return null } })
const tot = (e) => e.message.usage.input_tokens + e.message.usage.cache_creation_input_tokens + e.message.usage.cache_read_input_tokens
// The timestamp the fixture line with this uuid carries, read from the text without readUsage.
const tsOf = (text, uuid) => parsed(text).find((e) => e?.uuid === uuid).timestamp

// ---------------------------------------------------------------- clause 1: the pure decisions

const P = (more = {}) => ({ hook_event_name: 'PostToolBatch', session_id: 's', transcript_path: '/t.jsonl', cwd: '/p', tool_calls: [], ...more })
// Payloads gaugeSkip stands down on (old clause 1a), with the reason it gives.
const SKIPS = {
  'a Stop event': [P({ hook_event_name: 'Stop' }), 'not a PostToolBatch event (Stop)'],
  'a seat batch with agent_id a1 and agent_type Explore': [P({ agent_id: 'a1', agent_type: 'Explore' }), 'a seat batch (agent_id present)'],
  'a seat batch with an empty agent_id': [P({ agent_id: '' }), 'a seat batch (agent_id present)'],
  'an empty session_id': [P({ session_id: '' }), 'no session_id in the payload'],
  'an empty transcript_path': [P({ transcript_path: '' }), 'no transcript_path in the payload'],
}

test('1a: gaugeSkip returns null for a main-session PostToolBatch, and stands down with its reason for a Stop, a seat batch (agent_id a1, or empty), an empty session_id and an empty transcript_path', () => {
  assert.equal(gaugeSkip(P()), null)
  for (const [name, [p, reason]] of rows(SKIPS)) {
    assert.notEqual(gaugeSkip(p), null, name)
    assert.equal(gaugeSkip(p), reason, name)
  }
})

const rec = (...ls) => parseRecord(ls.join('\n')).entries
test('1b: lastOnOffEntry returns the on line alone, the off after an on, the on line (tier 1000) before a warned and a ready line, and null for a record with no auto-cycle line', () => {
  assert.equal(lastOnOffEntry(rec('- auto-cycle: on cap 10 tier 60%'))?.sub, 'on')
  assert.deepEqual(lastOnOffEntry(rec('- auto-cycle: on cap 10 tier 60%')), { kind: 'auto-cycle', sub: 'on', cap: 10, tier: '60%', line: 1 })
  assert.equal(lastOnOffEntry(rec('- auto-cycle: on cap 10 tier 60%', '- auto-cycle: off'))?.sub, 'off')
  assert.deepEqual(lastOnOffEntry(rec('- auto-cycle: on cap 10 tier 60%', '- auto-cycle: off')), { kind: 'auto-cycle', sub: 'off', line: 2 })
  const after = rec('- auto-cycle: off', '- auto-cycle: on cap 3 tier 1000', '- auto-cycle: warned s1 1000', '- auto-cycle: ready')
  assert.equal(lastOnOffEntry(after)?.tier, '1000')
  assert.deepEqual(lastOnOffEntry(after), { kind: 'auto-cycle', sub: 'on', cap: 3, tier: '1000', line: 2 })
  assert.equal(lastOnOffEntry(rec('- State: Open')), null)
})

// readUsage as the gauge calls it on a Claude Code transcript: text, the latch's last uuid, host claude.
const ru = (t, last = null) => readUsage(t, last, 'claude')
// readUsage as the deleted selftest called it, host left to its default.
const ru0 = (t, last = null) => readUsage(t, last)

test('1c: readUsage on a missing transcript (null) is unknown missing, with no used field', () => {
  assert.equal(ru(null).unknown, 'missing')
  assert.ok(!('used' in ru(null)))
  assert.ok(!('used' in ru0(null)))
  assert.deepEqual(ru(null), { unknown: 'missing' })
  assert.deepEqual(ru0(null), { unknown: 'missing' })
})

test('1d: readUsage on TRUNC (its only usage entry a truncated line) and on an empty text is unknown unparseable', () => {
  assert.equal(ru(TRUNC).unknown, 'unparseable')
  assert.deepEqual(ru(TRUNC), { unknown: 'unparseable' })
  assert.deepEqual(ru0(TRUNC), { unknown: 'unparseable' })
  assert.equal(ru('').unknown, 'unparseable')
  assert.deepEqual(ru(''), { unknown: 'unparseable' })
  assert.deepEqual(ru0(''), { unknown: 'unparseable' })
})

test('1e: readUsage on TRUNC_AFTER_GOOD skips the truncated last line and reads 40000 from the entry good', () => {
  assert.equal(ru(TRUNC_AFTER_GOOD).used, 40000)
  assert.equal(ru(TRUNC_AFTER_GOOD).uuid, 'good')
  assert.deepEqual(ru(TRUNC_AFTER_GOOD), { used: 40000, uuid: 'good', at: tsOf(TRUNC_AFTER_GOOD, 'good') })
  assert.deepEqual(ru0(TRUNC_AFTER_GOOD), { used: 40000, uuid: 'good', at: tsOf(TRUNC_AFTER_GOOD, 'good') })
})

test('1f: readUsage on REPEAT is stale when the latch saw r3, and reads 50000 at r3 when the latch saw r2', () => {
  assert.equal(ru(REPEAT, 'r3').unknown, 'stale')
  assert.deepEqual(ru(REPEAT, 'r3'), { unknown: 'stale' })
  assert.deepEqual(ru0(REPEAT, 'r3'), { unknown: 'stale' })
  assert.equal(ru(REPEAT, 'r2').used, 50000)
  assert.deepEqual(ru(REPEAT, 'r2'), { used: 50000, uuid: 'r3', at: tsOf(REPEAT, 'r3') })
  assert.deepEqual(ru0(REPEAT, 'r2'), { used: 50000, uuid: 'r3', at: tsOf(REPEAT, 'r3') })
})

test('1g: readUsage on REPEAT (three entries of one 50000 response) reads 50000 once, as r3, with a string timestamp', () => {
  assert.equal(ru(REPEAT).used, 50000)
  assert.equal(ru(REPEAT).uuid, 'r3')
  assert.equal(typeof ru(REPEAT).at, 'string')
  assert.deepEqual(ru(REPEAT), { used: 50000, uuid: 'r3', at: tsOf(REPEAT, 'r3') })
  assert.deepEqual(ru0(REPEAT), { used: 50000, uuid: 'r3', at: tsOf(REPEAT, 'r3') })
})

test('1h: readUsage on APIERR (a 90000 API-error entry after a 70000 real one) reads 70000 at real', () => {
  assert.equal(ru(APIERR).used, 70000)
  assert.equal(ru(APIERR).uuid, 'real')
  assert.deepEqual(ru(APIERR), { used: 70000, uuid: 'real', at: tsOf(APIERR, 'real') })
  assert.deepEqual(ru0(APIERR), { used: 70000, uuid: 'real', at: tsOf(APIERR, 'real') })
})

test('1h2: readUsage on APIERR0 (a zero-usage API-error entry after a 70000 real one) reads 70000 at real-z', () => {
  assert.equal(ru(APIERR0).used, 70000)
  assert.equal(ru(APIERR0).uuid, 'real-z')
  assert.deepEqual(ru(APIERR0), { used: 70000, uuid: 'real-z', at: tsOf(APIERR0, 'real-z') })
  assert.deepEqual(ru0(APIERR0), { used: 70000, uuid: 'real-z', at: tsOf(APIERR0, 'real-z') })
})

test('1i: readUsage skips a zero-total entry (ZERO reads 70000) and a sidechain entry (SIDE reads 30000)', () => {
  assert.equal(ru(ZERO).used, 70000)
  assert.deepEqual(ru(ZERO), { used: 70000, uuid: 'real0', at: tsOf(ZERO, 'real0') })
  assert.deepEqual(ru0(ZERO), { used: 70000, uuid: 'real0', at: tsOf(ZERO, 'real0') })
  assert.equal(ru(SIDE).used, 30000)
  assert.deepEqual(ru(SIDE), { used: 30000, uuid: 'main', at: tsOf(SIDE, 'main') })
  assert.deepEqual(ru0(SIDE), { used: 30000, uuid: 'main', at: tsOf(SIDE, 'main') })
})

const W = 200000
const CFG = 'configuration error: the auto-cycle tier set in the record is above 90% of the window, not a reading of context use'
// resolveTier as the gauge calls it: the tier text, the window, the first reading, HANDOFF_COST_TOKENS.
const rt = (tierText, window = W, firstUsed = null) => resolveTier({ tierText, window, firstUsed, handoffCost: HANDOFF_COST_TOKENS })

test('1j: resolveTier on a 200000 window resolves 120000, 60% and default to 120000 with no error (default as 60%), and 70% to 140000 as 70%', () => {
  assert.equal(rt('120000').tier, 120000)
  assert.equal(rt('120000').errors.length, 0)
  assert.deepEqual(rt('120000'), { tier: 120000, tierText: '120000', errors: [] })
  assert.equal(rt('60%').tier, 120000)
  assert.equal(rt('60%').errors.length, 0)
  assert.deepEqual(rt('60%'), { tier: 120000, tierText: '60%', errors: [] })
  assert.equal(rt('default').tier, 120000)
  assert.equal(rt('default').tierText, '60%')
  assert.deepEqual(rt('default'), { tier: 120000, tierText: '60%', errors: [] })
  assert.equal(rt('70%').tierText, '70%')
  assert.deepEqual(rt('70%'), { tier: 140000, tierText: '70%', errors: [] })
})

test('1k: resolveTier on 12k and % is the malformed-tier error with no number, and 60 resolves to 60 tokens', () => {
  assert.equal(rt('12k').tier, null)
  assert.ok(rt('12k').errors.includes('malformed tier "12k"'))
  assert.deepEqual(rt('12k'), { tier: null, tierText: '12k', errors: ['malformed tier "12k"'] })
  assert.equal(rt('60').tier, 60)
  assert.deepEqual(rt('60'), { tier: 60, tierText: '60', errors: [] })
  assert.equal(rt('%').tier, null)
  assert.deepEqual(rt('%'), { tier: null, tierText: '%', errors: ['malformed tier "%"'] })
})

test('1l: resolveTier on a 200000 window gives the above-90% error for 190000 and 95%, and none for 90%', () => {
  assert.ok(rt('190000').errors.includes(CFG))
  assert.deepEqual(rt('190000'), { tier: 190000, tierText: '190000', errors: [CFG] })
  assert.ok(rt('95%').errors.includes(CFG))
  assert.deepEqual(rt('95%'), { tier: 190000, tierText: '95%', errors: [CFG] })
  assert.ok(!rt('90%').errors.includes(CFG))
  assert.deepEqual(rt('90%'), { tier: 180000, tierText: '90%', errors: [] })
})

const FU = Math.ceil(W * 0.9) - HANDOFF_COST_TOKENS + 1
test('1l2: resolveTier reads the 90% check after the floor raise: 60% with a first reading of 115001 is raised to 180001 with the above-90% error, and 20000 with 10000 raised to 75000 has none', () => {
  assert.equal(FU, 115001)
  assert.equal(rt('60%', W, FU).tier, FU + HANDOFF_COST_TOKENS)
  assert.ok(rt('60%', W, FU).errors.includes(CFG))
  assert.deepEqual(rt('60%', W, FU), { tier: 180001, tierText: '180001', errors: ['tier 120000 below the floor 180001, raised to the floor', CFG] })
  assert.ok(!rt('20000', W, 10000).errors.includes(CFG))
  assert.deepEqual(rt('20000', W, 10000), { tier: 75000, tierText: '75000', errors: ['tier 20000 below the floor 75000, raised to the floor'] })
})

test('1m0: HANDOFF_COST_TOKENS is 65000, so a first reading of 10000 floors a 20000 tier at 75000', () => {
  assert.equal(HANDOFF_COST_TOKENS, 65000)
  assert.equal(rt('20000', W, 10000).tier, 75000)
  assert.equal(rt('20000', W, 10000).tierText, '75000')
  assert.deepEqual(rt('20000', W, 10000), { tier: 75000, tierText: '75000', errors: ['tier 20000 below the floor 75000, raised to the floor'] })
})

test('1m: resolveTier raises 20000 under a first reading of 10000 to the floor 75000 with the named error, and leaves 120000 with no error', () => {
  assert.equal(rt('20000', W, 10000).tier, 10000 + HANDOFF_COST_TOKENS)
  assert.ok(rt('20000', W, 10000).errors.includes(`tier 20000 below the floor ${10000 + HANDOFF_COST_TOKENS}, raised to the floor`))
  assert.equal(rt('20000', W, 10000).tierText, String(10000 + HANDOFF_COST_TOKENS))
  assert.equal(rt('120000', W, 10000).errors.length, 0)
  assert.deepEqual(rt('120000', W, 10000), { tier: 120000, tierText: '120000', errors: [] })
})

test('1n: resolveTier with no window gives window unknown: 120000 still resolves to 120000, 60% and default resolve to null', () => {
  assert.equal(rt('120000', null).tier, 120000)
  assert.ok(rt('120000', null).errors.includes('window unknown'))
  assert.deepEqual(rt('120000', null), { tier: 120000, tierText: '120000', errors: ['window unknown'] })
  assert.equal(rt('60%', null).tier, null)
  assert.ok(rt('60%', null).errors.includes('window unknown'))
  assert.deepEqual(rt('60%', null), { tier: null, tierText: '60%', errors: ['window unknown'] })
  assert.equal(rt('default', null).tier, null)
  assert.deepEqual(rt('default', null), { tier: null, tierText: '60%', errors: ['window unknown'] })
})

const reading = (used, uuid) => ({ used, uuid, at: '2026-09-23T12:00:00Z' })
// gaugeStep with every argument the gauge passes, warnedInRecord false as for a record with no warned line for the session.
const step = (latch, rd, sessionId = 's1', tier = 100000) => gaugeStep({ latch, reading: rd, tier, tierText: String(tier), sessionId, warnedInRecord: false })
// gaugeStep as the deleted selftest called it, warnedInRecord left to its default.
const step0 = (latch, rd, sessionId = 's1', tier = 100000) => gaugeStep({ latch, reading: rd, tier, tierText: String(tier), sessionId })
const fresh = (more) => ({ session_id: 's1', firstUsed: null, lastUuid: null, unknownRun: 0, warned: false, warnedTier: null, ...more })
const a = step(null, reading(10000, 'a'))
const b = step(a.latch, reading(110000, 'b'))
const c = step(b.latch, reading(150000, 'c'))
const d = step(c.latch, reading(150000, 'd'), 's2')
const a0 = step0(null, reading(10000, 'a'))
const b0 = step0(a0.latch, reading(110000, 'b'))
const c0 = step0(b0.latch, reading(150000, 'c'))
const d0 = step0(c0.latch, reading(150000, 'd'), 's2')

test('1o: gaugeStep at tier 100000: 10000 does not warn, 110000 warns with tier 100000, 150000 in the same session does not warn again', () => {
  assert.ok(!a.warn)
  assert.ok(b.warn)
  assert.equal(b.warnedTier, '100000')
  assert.ok(!c.warn)
  assert.equal(c.latch.warned, true)
  assert.equal(a.latch.firstUsed, 10000)
  assert.equal(c.latch.lastUuid, 'c')
  assert.deepEqual(a, { latch: fresh({ firstUsed: 10000, lastUuid: 'a' }), warn: false, warnedTier: null, facts: [] })
  assert.deepEqual(b, { latch: fresh({ firstUsed: 10000, lastUuid: 'b', warned: true, warnedTier: '100000' }), warn: true, warnedTier: '100000', facts: [] })
  assert.deepEqual(c, { latch: fresh({ firstUsed: 10000, lastUuid: 'c', warned: true, warnedTier: '100000' }), warn: false, warnedTier: null, facts: [] })
  assert.deepEqual(a0, a)
  assert.deepEqual(b0, b)
  assert.deepEqual(c0, c)
})

test('1p: gaugeStep on session s2 over s1\'s warned latch starts a fresh latch (first reading 150000) and warns again', () => {
  assert.ok(d.warn)
  assert.equal(d.latch.session_id, 's2')
  assert.equal(d.latch.firstUsed, 150000)
  assert.deepEqual(d, { latch: fresh({ session_id: 's2', firstUsed: 150000, lastUuid: 'd', warned: true, warnedTier: '100000' }), warn: true, warnedTier: '100000', facts: [] })
  assert.deepEqual(d0, d)
})

const u1 = step(null, { unknown: 'missing' })
const u2 = step(u1.latch, { unknown: 'stale' })
const u3 = step(u2.latch, { unknown: 'unparseable' })
const u4 = step(u3.latch, { unknown: 'missing' })
const g1 = step(u2.latch, reading(5000, 'g'))
const u10 = step0(null, { unknown: 'missing' })
const u20 = step0(u10.latch, { unknown: 'stale' })
const u30 = step0(u20.latch, { unknown: 'unparseable' })
const u40 = step0(u30.latch, { unknown: 'missing' })
const g10 = step0(u20.latch, reading(5000, 'g'))
const fact = (why, n) => `the context reading is unknown (${why}), reading ${n} in a row`

test('1q: gaugeStep on missing, stale, unparseable, missing: no warning on the first two, the third warns as unknown, the fourth does not, each with its unknown fact', () => {
  assert.ok(!u1.warn)
  assert.ok(!u2.warn)
  assert.ok(u3.warn)
  assert.equal(u3.warnedTier, 'unknown')
  assert.ok(!u4.warn)
  assert.ok(u1.facts.some((f) => /unknown/.test(f)))
  assert.equal(u3.latch.unknownRun, 3)
  assert.deepEqual(u1, { latch: fresh({ unknownRun: 1 }), warn: false, warnedTier: null, facts: [fact('missing', 1)] })
  assert.deepEqual(u2, { latch: fresh({ unknownRun: 2 }), warn: false, warnedTier: null, facts: [fact('stale', 2)] })
  assert.deepEqual(u3, { latch: fresh({ unknownRun: 3, warned: true, warnedTier: 'unknown' }), warn: true, warnedTier: 'unknown', facts: [fact('unparseable', 3)] })
  assert.deepEqual(u4, { latch: fresh({ unknownRun: 4, warned: true, warnedTier: 'unknown' }), warn: false, warnedTier: null, facts: [fact('missing', 4)] })
  assert.deepEqual([u10, u20, u30, u40], [u1, u2, u3, u4])
})

test('1r: gaugeStep on a 5000 reading after two unknowns resets the run to 0, so two more missing readings do not warn', () => {
  assert.equal(g1.latch.unknownRun, 0)
  assert.deepEqual(g1, { latch: fresh({ firstUsed: 5000, lastUuid: 'g' }), warn: false, warnedTier: null, facts: [] })
  const one = step(g1.latch, { unknown: 'missing' })
  assert.equal(one.warn, false)
  assert.deepEqual(one, { latch: fresh({ firstUsed: 5000, lastUuid: 'g', unknownRun: 1 }), warn: false, warnedTier: null, facts: [fact('missing', 1)] })
  const two = step(one.latch, { unknown: 'missing' })
  assert.equal(two.warn, false)
  assert.deepEqual(two, { latch: fresh({ firstUsed: 5000, lastUuid: 'g', unknownRun: 2 }), warn: false, warnedTier: null, facts: [fact('missing', 2)] })
  assert.deepEqual(g10, g1)
  const one0 = step0(g10.latch, { unknown: 'missing' })
  assert.equal(one0.warn, false)
  assert.deepEqual(one0, one)
  const two0 = step0(one0.latch, { unknown: 'missing' })
  assert.equal(two0.warn, false)
  assert.deepEqual(two0, two)
})

test('1s: gaugeStep with an unresolved tier (null, text 12k) does not warn on a 190000 reading', () => {
  const r = gaugeStep({ latch: null, reading: reading(190000, 'x'), tier: null, tierText: '12k', sessionId: 's', warnedInRecord: false })
  assert.ok(!r.warn)
  assert.deepEqual(r, { latch: fresh({ session_id: 's', firstUsed: 190000, lastUuid: 'x' }), warn: false, warnedTier: null, facts: [] })
  assert.deepEqual(gaugeStep({ latch: null, reading: reading(190000, 'x'), tier: null, tierText: '12k', sessionId: 's' }), r)
})

const ctx = gaugeContext({ warn: true, used: 130000, window: W, tier: 120000, tierText: '120000', facts: ['window unknown'] })
const ctxLong = gaugeContext({ warn: true, used: 130000, window: W, tier: 120000, tierText: '120000', facts: ['y'.repeat(3000)] })
// The warning gaugeContext gives for 130000 tokens of a 200000 window at tier 120000, before any fact.
const HEAD = "doctrine gauge: this session has used 130000 tokens of a 200000-token context window (65%), reaching the auto-cycle tier 120000. Doctrine step 5 states what follows this warning while auto-cycle is on. No new wave, round or repair is started. The seats already out are waited for. Their returns are integrated and their record lines written. The record's state line is written next. doctrine-handoff is run after that. The ready line `- auto-cycle: ready` is appended to the record. The turn ends with `auto-cycle: ready` as the last line of the assistant message."
// The three action sentences old clause 1t reads in the warning.
const ACTIONS = ['No new wave, round or repair is started.', 'The seats already out are waited for.', 'Their returns are integrated and their record lines written.']

test('1t: gaugeContext warning at 130000 of 200000 (tier 120000, fact window unknown) names the tokens, window, 65%, tier, the fact, step 5 and each action with both ready-line placements, no you must, must, system: or SYSTEM, within GAUGE_MAX (1000); with a 3000-character fact the whole context is GAUGE_MAX characters: the warning whole, then the facts cut to fit and an ellipsis', () => {
  assert.ok(ctx.includes('130000'))
  assert.ok(ctx.includes('200000'))
  assert.ok(ctx.includes('65%'))
  assert.ok(ctx.includes('120000'))
  assert.ok(ctx.includes('window unknown'))
  assert.match(ctx, /state line/)
  assert.match(ctx, /doctrine-handoff/)
  assert.ok(ctx.includes('auto-cycle: ready'))
  for (const t of rows(ACTIONS)) assert.ok(ctx.includes(t), t)
  assert.doesNotMatch(ctx, /current step/)
  assert.match(ctx, /step 5/)
  assert.match(ctx, /`- auto-cycle: ready` is appended to the record/)
  assert.match(ctx, /last line of the assistant message/)
  assert.doesNotMatch(ctx, /\b(you must|must|system:|SYSTEM)\b/)
  assert.equal(GAUGE_MAX, 1000)
  assert.ok(ctx.length <= GAUGE_MAX)
  assert.ok(ctxLong.length <= GAUGE_MAX)
  assert.ok(ctxLong.includes('auto-cycle: ready'))
  assert.equal(ctx, `${HEAD} doctrine gauge facts: window unknown.`)
  assert.equal(ctxLong, `${HEAD} ${`doctrine gauge facts: ${'y'.repeat(3000)}.`.slice(0, GAUGE_MAX - HEAD.length - 2)}…`)
  assert.equal(ctxLong.length, GAUGE_MAX)
})

// The class check (DR6-B1, RT7-B1). Hub step 5 states the actions on the warning and the gauge's warning restates them.
// Prose cannot be split into actions mechanically, so this checks two narrower things, and says so:
// - the pin: hub step 5's warning sentence is held here verbatim, and any edit to it fails, naming where it changed,
//   until a maintainer re-checks gaugeContext's warning against the new sentence and updates HUB_PIN;
// - the keys: the warning carries each key phrase below exactly once, in this order, one key per action of the pinned
//   sentence (the integrate verb and the final-message placement included).
// Its limit: an action added only to the warning, or worded without a key, is not seen, so a new hub action needs a
// new key when the pin is updated. The skill is read at ../plugins/doctrine/skills, which the mutation gate links.
const HUB = fs.readFileSync(path.join(import.meta.dirname, '..', 'plugins', 'doctrine', 'skills', 'doctrine', 'SKILL.md'), 'utf8')
const HUB_WARNING = /On the gauge's warning while auto-cycle is on,[^]*?as the message's last line\./.exec(HUB)?.[0] ?? ''
const HUB_PIN = "On the gauge's warning while auto-cycle is on, start no new wave, round or repair, wait for the seats already out, integrate their returns and write their record lines, then write the record's state line, run `doctrine-handoff`, append the ready line (one of the auto-cycle lines above) to the record, and end the turn with `auto-cycle: ready` as the message's last line."
const WARNING_KEYS = ['no new wave, round or repair', 'seats already out', 'integrat', 'record lines', 'state line', 'doctrine-handoff', 'ready line', 'last line']
/** Where `sentence` departs from the pin, or '' when it is the pinned sentence. */
const hubDrift = (sentence) => {
  if (sentence === HUB_PIN) return ''
  let i = 0
  while (i < sentence.length && sentence[i] === HUB_PIN[i]) i++
  return `hub step 5's warning sentence changed at character ${i}: now "${sentence.slice(i, i + 60)}", pinned "${HUB_PIN.slice(i, i + 60)}"; ` +
    're-check gaugeContext\'s warning against the new sentence, then update HUB_PIN and WARNING_KEYS'
}
/** The keys `text` does not carry exactly once in WARNING_KEYS order, lowercased; empty when every one is. */
const warningDrift = (text) => {
  const t = text.toLowerCase(), bad = []
  let at = -1
  for (const k of rows(WARNING_KEYS)) {
    const i = t.indexOf(k)
    if (i < 0 || t.indexOf(k, i + 1) >= 0 || i < at) bad.push(k)
    else at = i
  }
  return bad
}
const warningOf = (c) => c.slice(0, c.indexOf('doctrine gauge facts:') < 0 ? c.length : c.indexOf('doctrine gauge facts:'))
const B853 = warningOf(ctx).replace(/No new wave, round or repair is started\. The seats already out are waited for\. Their returns are integrated and their record lines written\./,
  'The work in hand is finished first, and no new wave, round or repair is started.')

test('1t2: hub step 5\'s warning sentence is the pinned one, and the pin and the 1t warning each carry the eight key phrases exactly once in order', () => {
  assert.equal(WARNING_KEYS.length, 8)
  assert.notEqual(HUB_WARNING, '')
  assert.equal(hubDrift(HUB_WARNING), '')
  assert.deepEqual(warningDrift(HUB_PIN), [])
  assert.deepEqual(warningDrift(warningOf(ctx)), [])
})

test('1t3: the keys trip on the warning as it stood before the seats were waited for (B853), which lacks seats already out', () => {
  assert.notEqual(B853, warningOf(ctx))
  assert.ok(B853.includes('The work in hand is finished first'))
  assert.ok(warningDrift(B853).includes('seats already out'))
})

// RT7-B1: the red team's drifts. Two hub edits (an added action, a changed verb) and a warning whose final-message
// sentence moved before the handoff sentence.
const HUB_ADDED = HUB_WARNING.replace(', then write the record\'s state line', ', run the full test suite, then write the record\'s state line')
const HUB_VERB = HUB_WARNING.replace('integrate their returns and write their record lines', 'write their returns and their record lines')
const LAST = 'The turn ends with `auto-cycle: ready` as the last line of the assistant message.'
const MOVED = warningOf(ctx).replace(` ${LAST}`, '').replace('doctrine-handoff is run after that.', `${LAST} doctrine-handoff is run after that.`)

test('1t4: the pin trips on an added suite run in the hub sentence and on its integrate verb changed, each named at its character', () => {
  assert.match(hubDrift(HUB_ADDED), /changed at character \d+: now "run the full test suite/)
  assert.match(hubDrift(HUB_VERB), /changed at character \d+: now "write their returns/)
})

test('1t5: the keys trip on the final-message sentence moved before the handoff sentence, naming last line alone', () => {
  assert.equal(JSON.stringify(warningDrift(MOVED)), '["last line"]')
})

const ctxU = gaugeContext({ warn: true, used: null, window: null, tier: null, tierText: 'unknown', facts: [] })
const UNKNOWN_HEAD = (windowText) => `doctrine gauge: three context readings in a row were unknown, so the used tokens of a ${windowText} are unknown and the auto-cycle warning fires as tier unknown.${HEAD.slice(HEAD.indexOf(' Doctrine step 5'))}`

test('1u: gaugeContext unknown warning with no window says unknown, states no number of four or more digits and carries auto-cycle: ready', () => {
  assert.match(ctxU, /unknown/)
  assert.doesNotMatch(ctxU, /\b\d{4,}\b/)
  assert.ok(ctxU.includes('auto-cycle: ready'))
  assert.equal(ctxU, UNKNOWN_HEAD('context window of unknown size'))
})

const ctxUW = gaugeContext({ warn: true, used: null, window: W, tier: null, tierText: 'unknown', facts: [] })
test('1u2: gaugeContext unknown warning names the 200000-token context window when given one, and a context window of unknown size with none', () => {
  assert.ok(ctxUW.includes('200000-token context window'))
  assert.match(ctxU, /context window of unknown size/)
  assert.equal(ctxUW, UNKNOWN_HEAD('200000-token context window'))
})

test('3u: without the check, HUB_ADDED carries the added suite run, HUB_VERB lacks integrate, and MOVED puts its last-line sentence before the handoff sentence at the same length', () => {
  assert.notEqual(HUB_ADDED, HUB_WARNING)
  assert.ok(HUB_ADDED.includes('run the full test suite, then write'))
  assert.notEqual(HUB_VERB, HUB_WARNING)
  assert.ok(!HUB_VERB.includes('integrate'))
  assert.ok(MOVED.includes(LAST))
  assert.ok(MOVED.indexOf(LAST) < MOVED.indexOf('doctrine-handoff is run'))
  assert.equal(MOVED.length, warningOf(ctx).length)
})

test('3t: without the gauge, the hub sentence the class check read opens on the warning and says wait for the seats already out', () => {
  assert.ok(HUB_WARNING.startsWith("On the gauge's warning while auto-cycle is on,"))
  assert.match(HUB_WARNING, /wait for the seats already out/)
})

// ---------------------------------------------------------------- clause 3: the transcript fixtures carry it

test('3a: without the gauge, REPEAT\'s three assistant entries share one usage of 50000 under three distinct uuids', () => {
  const es = parsed(REPEAT).filter((e) => e?.type === 'assistant')
  assert.equal(es.length, 3)
  assert.equal(new Set(es.map(tot)).size, 1)
  assert.equal(new Set(es.map((e) => e.uuid)).size, 3)
  assert.equal(tot(es[0]), 50000)
})

test('3b: without the gauge, APIERR ends in a flagged API-error entry above its 70000 real one, ZERO\'s second entry totals zero unflagged, and SIDE\'s second is a sidechain above the first', () => {
  const es = parsed(APIERR).filter((e) => e?.type === 'assistant'); const z = parsed(ZERO); const s = parsed(SIDE)
  assert.equal(es.at(-1).isApiErrorMessage, true)
  assert.ok(tot(es.at(-1)) > tot(es[0]))
  assert.equal(tot(es[0]), 70000)
  assert.equal(tot(z[1]), 0)
  assert.ok(!z[1].isApiErrorMessage)
  assert.equal(s[1].isSidechain, true)
  assert.ok(tot(s[1]) > tot(s[0]))
})

test('3c: without the gauge, each truncated line fails to parse and TRUNC holds no other assistant entry', () => {
  assert.equal(parsed(TRUNC).at(-1), null)
  assert.equal(parsed(TRUNC).filter((e) => e?.type === 'assistant').length, 0)
  assert.equal(parsed(TRUNC_AFTER_GOOD).at(-1), null)
})

test('3b2: without the gauge, APIERR0 ends in a flagged API-error entry whose three input counts total zero, after a 70000 real one', () => {
  const es = parsed(APIERR0).filter((e) => e?.type === 'assistant')
  assert.equal(es.length, 2)
  assert.equal(es[1].isApiErrorMessage, true)
  assert.equal(tot(es[1]), 0)
  assert.equal(tot(es[0]), 70000)
})
