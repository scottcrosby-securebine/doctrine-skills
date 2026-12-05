// node:test suite over hooks/dctr-usage.mjs: each export tested at its own seam, each stand-down or refusal beside its
// known-good twin. Pure: no tmp dir, no process, no herdr; the one file read is the hub's SKILL.md for the warning pin.
// Every module-scope table, emptied, trips a test. Titles name the cases each test runs and the outcome it asserts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  gaugeSkip, readUsage, HANDOFF_COST_TOKENS, resolveTier, capacityDecision, firstUsage, ownLatch, firstUsedOf, gaugeStep,
  GAUGE_MAX, gaugeContext,
} from './dctr-usage.mjs'

// A known reading compared whole, and carrying no `unknown` key in any form, since callers read that key directly.
const known = (r, expected, msg) => { assert.deepEqual(r, expected, msg); assert.ok(!('unknown' in r), msg) }
// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }

// ---------------------------------------------------------------- transcript fixtures, in the probed shape

// One assistant entry whose input, cache-creation and cache-read tokens total `used` (all zero for 0).
const entry = (used, uuid, { side = false, apiError = false } = {}) => JSON.stringify({
  parentUuid: null, isSidechain: side, type: 'assistant', uuid, timestamp: `2026-09-23T12:00:00.000Z`,
  ...(apiError ? { isApiErrorMessage: true } : {}),
  message: { id: 'msg_1', role: 'assistant', usage: { input_tokens: used === 0 ? 0 : 2, cache_creation_input_tokens: used === 0 ? 0 : 1000, cache_read_input_tokens: used === 0 ? 0 : used - 1002, output_tokens: 10 } },
})
const lines = (...ls) => ls.join('\n') + '\n'

// The gauge selftest's fixture constructors and transcripts, copied verbatim from hooks/dctr-gauge.selftest.mjs and built in
// its order, so each carried readUsage case runs on the bytes its old clause ran on, timestamps included.
let seq = 0
const gEntry = (used, { uuid = `u${++seq}`, side = false, apiError = false, msgId = 'msg_1' } = {}) => JSON.stringify({
  parentUuid: null, isSidechain: side, type: 'assistant', uuid, timestamp: `2026-09-23T12:00:${String(seq % 60).padStart(2, '0')}.000Z`,
  ...(apiError ? { isApiErrorMessage: true } : {}),
  message: { id: msgId, role: 'assistant', usage: { input_tokens: used === 0 ? 0 : 2, cache_creation_input_tokens: used === 0 ? 0 : 1000, cache_read_input_tokens: used === 0 ? 0 : used - 1002, output_tokens: 10 } },
})
const gUser = () => JSON.stringify({ type: 'user', uuid: `u${++seq}`, isSidechain: false, message: { role: 'user', content: 'x' } })
const REPEAT = lines(gUser(), gEntry(50000, { uuid: 'r1' }), gEntry(50000, { uuid: 'r2' }), gEntry(50000, { uuid: 'r3' }))
const APIERR = lines(gEntry(70000, { uuid: 'real' }), gUser(), gEntry(90000, { uuid: 'err', apiError: true }))
const APIERR0 = lines(gEntry(70000, { uuid: 'real-z' }), gUser(), gEntry(0, { uuid: 'err-z', apiError: true }))
const ZERO = lines(gEntry(70000, { uuid: 'real0' }), gEntry(0, { uuid: 'zero' }))
const SIDE = lines(gEntry(30000, { uuid: 'main' }), gEntry(90000, { uuid: 'side', side: true }))
const TRUNC = lines(gUser(), gEntry(60000, { uuid: 't1' }).slice(0, 80))
const TRUNC_AFTER_GOOD = lines(gEntry(40000, { uuid: 'good' }), gEntry(60000, { uuid: 't2' }).slice(0, 80))
// The timestamp a fixture line with this uuid carries, read from the text without readUsage.
const tsOf = (text, uuid) => text.split('\n').map((l) => { try { return JSON.parse(l) } catch { return null } }).find((e) => e?.uuid === uuid).timestamp

// Transcripts readUsage reads to a reading: [text, used, uuid].
const READS = {
  'three repeated entries of one response, read once as the last': [REPEAT, 50000, 'r3'],
  'an API-error entry with nonzero usage after a real one': [APIERR, 70000, 'real'],
  'an API-error entry with zero usage after a real one': [APIERR0, 70000, 'real-z'],
  'a zero-total entry after a real one': [ZERO, 70000, 'real0'],
  'a sidechain entry after a main one': [SIDE, 30000, 'main'],
  'two turns of two responses, 99000 then 30000, read as the later': [lines(gEntry(99000, { uuid: 'peak' }), gUser(), gEntry(30000, { uuid: 'later', msgId: 'msg_2' })), 30000, 'later'],
  'a truncated last line after a good entry': [TRUNC_AFTER_GOOD, 40000, 'good'],
}
// Transcripts readUsage reads as unknown: [text, reason].
const UNKNOWNS = {
  'null': [null, 'missing'],
  'undefined': [undefined, 'missing'],
  'an empty text': ['', 'unparseable'],
  'a truncated only usage entry': [TRUNC, 'unparseable'],
  'only a zero-total entry': [lines(entry(0, 'z')), 'unparseable'],
  'only an API-error entry': [lines(entry(90000, 'e', { apiError: true })), 'unparseable'],
  'only a sidechain entry': [lines(entry(90000, 's', { side: true })), 'unparseable'],
  'only a user entry carrying usage': [lines(JSON.stringify({ ...JSON.parse(entry(90000, 'u')), type: 'user' })), 'unparseable'],
}

// ---------------------------------------------------------------- gaugeSkip

const P = (more = {}) => ({ hook_event_name: 'PostToolBatch', session_id: 's', transcript_path: '/t.jsonl', cwd: '/p', tool_calls: [], ...more })
const ROLLOUT = '/h/.codex/sessions/2026/rollout-2026-09-23T12-00-00-abc.jsonl'
// Payloads gaugeSkip stands down on: [payload, its exact reason].
const SKIPS = {
  'no payload': [null, 'not a PostToolBatch event (none)'],
  'a Stop event': [P({ hook_event_name: 'Stop' }), 'not a PostToolBatch event (Stop)'],
  'a Claude Code PostToolUse': [P({ hook_event_name: 'PostToolUse' }), 'not a PostToolBatch event (PostToolUse)'],
  'a seat batch with agent_id and agent_type': [P({ agent_id: 'a1', agent_type: 'Explore' }), 'a seat batch (agent_id present)'],
  'a seat batch with an empty agent_id': [P({ agent_id: '' }), 'a seat batch (agent_id present)'],
  'a Codex seat PostToolUse': [P({ hook_event_name: 'PostToolUse', transcript_path: ROLLOUT, agent_id: 'a2' }), 'a seat batch (agent_id present)'],
  'an empty session_id': [P({ session_id: '' }), 'no session_id in the payload'],
  'an empty transcript_path': [P({ transcript_path: '' }), 'no transcript_path in the payload'],
}

test('gaugeSkip returns null for a main-session PostToolBatch and for a Codex main-session PostToolUse on a rollout transcript', () => {
  assert.equal(gaugeSkip(P()), null)
  assert.equal(gaugeSkip(P({ hook_event_name: 'PostToolUse', transcript_path: ROLLOUT })), null)
})

test('gaugeSkip stands down with its exact reason for no payload, a Stop, a Claude Code PostToolUse, a seat batch (agent_id set, empty, or on Codex), an empty session_id and an empty transcript_path', () => {
  for (const [name, [p, reason]] of rows(SKIPS)) assert.equal(gaugeSkip(p), reason, name)
})

// ---------------------------------------------------------------- readUsage

test('readUsage reads the last main-thread entry with nonzero usage: repeated entries once as the last, the later of two turns of two responses (30000 after 99000), past an API-error entry (nonzero or zero), a zero-total entry, a sidechain entry and a truncated last line', () => {
  for (const [name, [text, used, uuid]] of rows(READS)) {
    known(readUsage(text, null, 'claude'), { used, uuid, at: tsOf(text, uuid) }, name)
  }
})

test('readUsage is unknown and carries no used field: missing for null and undefined, unparseable for an empty text, a truncated only entry, and only a zero-total, an API-error, a sidechain or a user entry carrying usage', () => {
  for (const [name, [text, reason]] of rows(UNKNOWNS)) {
    const r = readUsage(text, null, 'claude')
    assert.deepEqual(r, { unknown: reason }, name)
    assert.ok(!('used' in r), name)
  }
})

test('readUsage is stale when the last entry is the uuid the latch saw, and reads the last entry r3 when the latch saw the earlier r2', () => {
  const [text] = READS['three repeated entries of one response, read once as the last']
  assert.deepEqual(readUsage(text, 'r3', 'claude'), { unknown: 'stale' })
  known(readUsage(text, 'r2', 'claude'), { used: 50000, uuid: 'r3', at: tsOf(text, 'r3') })
})

test('readUsage on host codex reads the later of two token_count events (T2, 4321 tokens, over T1, 1234), not the Claude Code entry shape, which host claude and the default host read (70000)', () => {
  const tc = (ts, n) => JSON.stringify({ timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: n }, model_context_window: 272000 } } })
  const text = lines(entry(70000, 'claude-shaped'), tc('T1', 1234), tc('T2', 4321))
  known(readUsage(text, null, 'codex'), { used: 4321, uuid: 'T2', at: 'T2', window: 272000 })
  known(readUsage(text, null, 'claude'), { used: 70000, uuid: 'claude-shaped', at: tsOf(text, 'claude-shaped') })
  known(readUsage(text, null), { used: 70000, uuid: 'claude-shaped', at: tsOf(text, 'claude-shaped') })
})

// ---------------------------------------------------------------- firstUsage

// The orchestrate selftest's capacity fixture, field for field: role assistant and no message id, 4 input tokens, the
// rest cache creation, cache reads explicitly zero.
const creationOnly = (n, uuid) => JSON.stringify({ type: 'assistant', uuid, isSidechain: false, timestamp: '2026-11-08T10:00:00.000Z', message: { role: 'assistant', usage: { input_tokens: 4, cache_creation_input_tokens: n - 4, cache_read_input_tokens: 0, output_tokens: 10 } } })

// The orchestrate selftest's lead ahead of each first reading, line for line: its user line (no isSidechain field), a 30000-token sidechain entry in its shape
// (4 input tokens, the rest cache creation, zero cache reads), an assistant entry whose usage is `{ input_tokens: 0 }`
// alone, and a truncated line.
const LEAD = [JSON.stringify({ type: 'user', uuid: 'u0', message: { role: 'user', content: 'resume' } }), JSON.stringify({ ...JSON.parse(creationOnly(30000, 's')), isSidechain: true }), JSON.stringify({ type: 'assistant', uuid: 'z', message: { usage: { input_tokens: 0 } } }), '{"type":"assis']
const inputOnly = (n, uuid) => JSON.stringify({ type: 'assistant', uuid, isSidechain: false, timestamp: 'T', message: { usage: { input_tokens: n } } })

test('firstUsage reads the first main-thread reading, 94999 before 100000 and 100000 before 94999, with no lead and after the four-line orchestrate lead (a user line, a zero-cache-read sidechain entry, an input_tokens: 0 entry, a truncated line), for entries with cache reads and a message id, in the shape of the orchestrate fixture (role assistant, no message id, 4 input tokens, the rest cache creation), and with input_tokens alone; the lead alone is unparseable', () => {
  assert.equal(LEAD.length, 4)
  assert.deepEqual(firstUsage(lines(...LEAD)), { unknown: 'unparseable' })
  for (const lead of [[], LEAD]) {
    for (const make of [entry, creationOnly, inputOnly]) {
      for (const [first, second] of [[94999, 100000], [100000, 94999]]) {
        const later = make(second, 'b').replace(/"timestamp":"[^"]*"/, '"timestamp":"2026-12-31T23:59:59.000Z"')
        const text = lines(...lead, make(first, 'a'), later)
        known(firstUsage(text), { used: first, uuid: 'a', at: tsOf(text, 'a') }, `${make.name} lead ${lead.length} first ${first}`)
      }
    }
  }
})

test('firstUsage skips the entries readUsage skips: a zero-total, an API-error, a sidechain and a truncated entry before a real one', () => {
  const text = lines(entry(0, 'z'), entry(90000, 'e', { apiError: true }), entry(30000, 's', { side: true }), entry(70000, 't').slice(0, 40), entry(12345, 'real'))
  known(firstUsage(text), { used: 12345, uuid: 'real', at: '2026-09-23T12:00:00.000Z' })
})

test('firstUsage is unknown: missing for null and undefined, unparseable for an empty text and a text with no usable entry', () => {
  assert.deepEqual(firstUsage(null), { unknown: 'missing' })
  assert.deepEqual(firstUsage(undefined), { unknown: 'missing' })
  assert.deepEqual(firstUsage(''), { unknown: 'unparseable' })
  assert.deepEqual(firstUsage(lines(entry(0, 'z'))), { unknown: 'unparseable' })
})

// ---------------------------------------------------------------- HANDOFF_COST_TOKENS and resolveTier

const W = 200000
const OVER90 = 'configuration error: the auto-cycle tier set in the record is above 90% of the window, not a reading of context use'
const rt = (tierText, window = W, firstUsed = null) => resolveTier({ tierText, window, firstUsed, handoffCost: HANDOFF_COST_TOKENS })

test('HANDOFF_COST_TOKENS is 65000, and a first reading of 10000 floors a 20000 tier at 75000', () => {
  assert.equal(HANDOFF_COST_TOKENS, 65000)
  assert.deepEqual(rt('20000', W, 10000), { tier: 75000, tierText: '75000', errors: ['tier 20000 below the floor 75000, raised to the floor'] })
})

test('resolveTier resolves a token tier 120000, a percent tier 60% and the default to 120000 of a 200000 window with no error, the default labelled 60% and 70% labelled 70%', () => {
  assert.deepEqual(rt('120000'), { tier: 120000, tierText: '120000', errors: [] })
  assert.deepEqual(rt('60%'), { tier: 120000, tierText: '60%', errors: [] })
  assert.deepEqual(rt('default'), { tier: 120000, tierText: '60%', errors: [] })
  assert.deepEqual(rt(undefined), { tier: 120000, tierText: '60%', errors: [] })
  assert.deepEqual(rt('70%'), { tier: 140000, tierText: '70%', errors: [] })
})

test('resolveTier rounds a percent tier to the nearest token: 61% of 200001 is 122001', () => {
  assert.deepEqual(rt('61%', 200001), { tier: 122001, tierText: '61%', errors: [] })
})

test('resolveTier returns no number and the malformed error for 12k and %, and resolves 60 as 60 tokens', () => {
  assert.deepEqual(rt('12k'), { tier: null, tierText: '12k', errors: ['malformed tier "12k"'] })
  assert.deepEqual(rt('%'), { tier: null, tierText: '%', errors: ['malformed tier "%"'] })
  assert.deepEqual(rt('60'), { tier: 60, tierText: '60', errors: [] })
})

test('resolveTier reports the 90% error for 190000 tokens and 95%, and not for 90%', () => {
  assert.deepEqual(rt('190000'), { tier: 190000, tierText: '190000', errors: [OVER90] })
  assert.deepEqual(rt('95%'), { tier: 190000, tierText: '95%', errors: [OVER90] })
  assert.deepEqual(rt('90%'), { tier: 180000, tierText: '90%', errors: [] })
})

test('resolveTier raises a tier below the floor to the first reading plus the handoff cost with the floor error, leaves 120000 above the 75000 floor a first reading of 10000 gives untouched, and reports the 90% error on a floor raised past 90% of the window', () => {
  assert.deepEqual(rt('120000', W, 10000), { tier: 120000, tierText: '120000', errors: [] })
  const fu = Math.ceil(W * 0.9) - HANDOFF_COST_TOKENS + 1
  const floor = fu + HANDOFF_COST_TOKENS
  assert.deepEqual(rt('60%', W, fu), { tier: floor, tierText: String(floor), errors: [`tier 120000 below the floor ${floor}, raised to the floor`, OVER90] })
})

test('resolveTier with an unknown window (null, 0, -1 or NaN) reports window unknown, still resolves a token tier, and resolves a percent or default tier to no number', () => {
  for (const win of [null, 0, -1, NaN]) {
    assert.deepEqual(rt('120000', win), { tier: 120000, tierText: '120000', errors: ['window unknown'] }, String(win))
    assert.deepEqual(rt('60%', win), { tier: null, tierText: '60%', errors: ['window unknown'] }, String(win))
    assert.deepEqual(rt('default', win), { tier: null, tierText: '60%', errors: ['window unknown'] }, String(win))
  }
})

// ---------------------------------------------------------------- capacityDecision

// E15-D51's seven cases: [window, load, tier, accept].
const CAPACITY = {
  '1a load plus margin passes the tier, though it fits the window: refuse': [200000, 100000, 160000, false],
  '1b load plus margin passes the tier and the window: refuse': [200000, 138000, 160000, false],
  '1c the E14 resume load at a 1M window: accept': [1000000, 47600, 200000, true],
  '1d one token below the boundary: accept': [200000, 94999, 160000, true],
  '1e on the boundary, strictly below and never equal: refuse': [200000, 95000, 160000, false],
  '1f one token above the boundary: refuse': [200000, 95001, 160000, false],
  '1g below the tier, but the tier is above the window: refuse': [200000, 138000, 220000, false],
}

test('capacityDecision accepts only where load plus HANDOFF_COST_TOKENS is strictly below the tier and the tier is at most the window, on E15-D51\'s seven cases 1a to 1g', () => {
  for (const [name, [window, load, tier, accept]] of rows(CAPACITY)) {
    assert.deepEqual(capacityDecision({ window, load, tier }), { accept, window, load, tier, need: load + 65000, margin: 65000 }, name)
  }
})

test('capacityDecision accepts a tier equal to the window: load 10000, tier 200000, window 200000', () => {
  assert.deepEqual(capacityDecision({ window: 200000, load: 10000, tier: 200000 }), { accept: true, window: 200000, load: 10000, tier: 200000, need: 75000, margin: 65000 })
})

// ---------------------------------------------------------------- ownLatch and firstUsedOf

test('ownLatch returns the latch for its own session id and null for another id or no latch', () => {
  const l = { session_id: 's1', warned: true }
  assert.equal(ownLatch(l, 's1'), l)
  assert.equal(ownLatch(l, 's2'), null)
  assert.equal(ownLatch(null, 's1'), null)
})

test('firstUsedOf takes the latch\'s first reading (0 included), else the reading\'s used, else null for an unknown or no reading', () => {
  assert.equal(firstUsedOf({ firstUsed: 7 }, { used: 9 }), 7)
  assert.equal(firstUsedOf({ firstUsed: 0 }, { used: 9 }), 0)
  assert.equal(firstUsedOf({ firstUsed: null }, { used: 9 }), 9)
  assert.equal(firstUsedOf(null, { unknown: 'missing' }), null)
  assert.equal(firstUsedOf(null, null), null)
})

// ---------------------------------------------------------------- gaugeStep

const reading = (used, uuid) => ({ used, uuid, at: '2026-09-23T12:00:00Z' })
// Every argument hooks/dctr-gauge.mjs passes, warnedInRecord included, as the hook passes it.
const step = (latch, rd, sessionId = 's1', tier = 100000, warnedInRecord = false) => gaugeStep({ latch, reading: rd, tier, tierText: String(tier), sessionId, warnedInRecord })
// A whole gaugeStep result: the latch's six fields, then warn, warnedTier and facts.
const L = (session_id, firstUsed, lastUuid, unknownRun, warned, warnedTier) => ({ session_id, firstUsed, lastUuid, unknownRun, warned, warnedTier })
const R = (latch, warn, warnedTier, facts = []) => ({ latch, warn, warnedTier, facts })
const FACT = (why, n) => `the context reading is unknown (${why}), reading ${n} in a row`

test('gaugeStep below the tier does not warn, the crossing warns once with the tier, a second crossing in the same session does not, and the latch holds the first reading from the first batch on and the last uuid', () => {
  const a = step(null, reading(10000, 'a'))
  const b = step(a.latch, reading(110000, 'b'))
  const c = step(b.latch, reading(150000, 'c'))
  assert.deepEqual(a, R(L('s1', 10000, 'a', 0, false, null), false, null))
  assert.deepEqual(b, R(L('s1', 10000, 'b', 0, true, '100000'), true, '100000'))
  assert.deepEqual(c, R(L('s1', 10000, 'c', 0, true, '100000'), false, null))
})

test('gaugeStep on one latch at tier 75000 does not warn at 10000 or 74999 and warns at 75000 with warnedTier 75000; on a fresh latch at tier 100000 it warns at 100000 and not at 99999', () => {
  const a = step(null, reading(10000, 'a'), 's1', 75000)
  const b = step(a.latch, reading(74999, 'b'), 's1', 75000)
  const c = step(b.latch, reading(75000, 'c'), 's1', 75000)
  assert.deepEqual(a, R(L('s1', 10000, 'a', 0, false, null), false, null))
  assert.deepEqual(b, R(L('s1', 10000, 'b', 0, false, null), false, null))
  assert.deepEqual(c, R(L('s1', 10000, 'c', 0, true, '75000'), true, '75000'))
  assert.deepEqual(step(null, reading(100000, 'eq')), R(L('s1', 100000, 'eq', 0, true, '100000'), true, '100000'))
  assert.deepEqual(step(null, reading(99999, 'below')), R(L('s1', 99999, 'below', 0, false, null), false, null))
})

test('gaugeStep starts a fresh latch for a new session id and warns again, its first reading its own (150000, not the old session\'s 10000)', () => {
  const first = step(null, reading(10000, 'a'))
  assert.deepEqual(first, R(L('s1', 10000, 'a', 0, false, null), false, null))
  const old = step(first.latch, reading(150000, 'c'))
  assert.deepEqual(old, R(L('s1', 10000, 'c', 0, true, '100000'), true, '100000'))
  assert.deepEqual(step(old.latch, reading(150000, 'd'), 's2'), R(L('s2', 150000, 'd', 0, true, '100000'), true, '100000'))
})

test('gaugeStep does not warn past the tier when warnedInRecord is true, with no latch or with an unwarned latch', () => {
  assert.deepEqual(step(null, reading(150000, 'x'), 's1', 100000, true), R(L('s1', 150000, 'x', 0, true, null), false, null))
  const unwarned = step(null, reading(10000, 'a'))
  assert.deepEqual(unwarned, R(L('s1', 10000, 'a', 0, false, null), false, null))
  assert.deepEqual(step(unwarned.latch, reading(150000, 'y'), 's1', 100000, true), R(L('s1', 10000, 'y', 0, true, null), false, null))
})

test('gaugeStep warns once with unknown on the third unknown reading in a row, not on the first, second or fourth, and states each unknown as a fact naming its reason and run', () => {
  const u1 = step(null, { unknown: 'missing' })
  const u2 = step(u1.latch, { unknown: 'stale' })
  const u3 = step(u2.latch, { unknown: 'unparseable' })
  const u4 = step(u3.latch, { unknown: 'missing' })
  assert.deepEqual(u1, R(L('s1', null, null, 1, false, null), false, null, [FACT('missing', 1)]))
  assert.deepEqual(u2, R(L('s1', null, null, 2, false, null), false, null, [FACT('stale', 2)]))
  assert.deepEqual(u3, R(L('s1', null, null, 3, true, 'unknown'), true, 'unknown', [FACT('unparseable', 3)]))
  assert.deepEqual(u4, R(L('s1', null, null, 4, true, 'unknown'), false, null, [FACT('missing', 4)]))
})

test('gaugeStep does not warn again on a 110000 reading past tier 100000 after warning on three unknowns', () => {
  const u1 = step(null, { unknown: 'missing' })
  const u2 = step(u1.latch, { unknown: 'missing' })
  const u3 = step(u2.latch, { unknown: 'missing' })
  assert.deepEqual(u1, R(L('s1', null, null, 1, false, null), false, null, [FACT('missing', 1)]))
  assert.deepEqual(u2, R(L('s1', null, null, 2, false, null), false, null, [FACT('missing', 2)]))
  assert.deepEqual(u3, R(L('s1', null, null, 3, true, 'unknown'), true, 'unknown', [FACT('missing', 3)]))
  assert.deepEqual(step(u3.latch, reading(110000, 'k')), R(L('s1', 110000, 'k', 0, true, 'unknown'), false, null))
})

test('gaugeStep resets the unknown run on a good reading, so two unknowns after it do not warn', () => {
  const u1 = step(null, { unknown: 'missing' })
  const u2 = step(u1.latch, { unknown: 'stale' })
  assert.deepEqual(u1, R(L('s1', null, null, 1, false, null), false, null, [FACT('missing', 1)]))
  assert.deepEqual(u2, R(L('s1', null, null, 2, false, null), false, null, [FACT('stale', 2)]))
  const g = step(u2.latch, reading(5000, 'g'))
  assert.deepEqual(g, R(L('s1', 5000, 'g', 0, false, null), false, null))
  const m1 = step(g.latch, { unknown: 'missing' })
  const m2 = step(m1.latch, { unknown: 'missing' })
  assert.deepEqual(m1, R(L('s1', 5000, 'g', 1, false, null), false, null, [FACT('missing', 1)]))
  assert.deepEqual(m2, R(L('s1', 5000, 'g', 2, false, null), false, null, [FACT('missing', 2)]))
})

test('gaugeStep does not warn on a reading past any tier when the tier is null or undefined', () => {
  for (const tier of [null, undefined]) {
    const r = gaugeStep({ latch: null, reading: reading(190000, 'x'), tier, tierText: '12k', sessionId: 's', warnedInRecord: false })
    assert.deepEqual(r, R(L('s', 190000, 'x', 0, false, null), false, null), String(tier))
  }
})

test('gaugeStep does not change the latch object it was given', () => {
  const latch = { session_id: 's1', firstUsed: 1, lastUuid: 'p', unknownRun: 0, warned: false, warnedTier: null }
  const copy = { ...latch }
  assert.deepEqual(step(latch, reading(150000, 'z')), R(L('s1', 1, 'z', 0, true, '100000'), true, '100000'))
  assert.deepEqual(latch, copy)
})

// ---------------------------------------------------------------- gaugeContext

const ACTIONS = [
  'Doctrine step 5 states what follows this warning while auto-cycle is on.',
  'No new wave, round or repair is started.',
  'The seats already out are waited for.',
  'Their returns are integrated and their record lines written.',
  'The record\'s state line is written next.',
  'doctrine-handoff is run after that.',
  'The ready line `- auto-cycle: ready` is appended to the record.',
  'The turn ends with `auto-cycle: ready` as the last line of the assistant message.',
]
const ctx = gaugeContext({ warn: true, used: 130000, window: W, tier: 120000, tierText: '120000', facts: ['window unknown'] })

test('GAUGE_MAX is 1000', () => assert.equal(GAUGE_MAX, 1000))

test('gaugeContext\'s warning is exactly the reading sentence (130000 of a 200000-token window, 65%, tier 120000), the eight action sentences in order, and the facts', () => {
  assert.equal(ctx, [
    'doctrine gauge: this session has used 130000 tokens of a 200000-token context window (65%), reaching the auto-cycle tier 120000.',
    ...ACTIONS, 'doctrine gauge facts: window unknown.',
  ].join(' '))
})

test('gaugeContext rounds the percent to the nearest whole: 131000 of 200000 is 66%', () => {
  assert.match(gaugeContext({ warn: true, used: 131000, window: W, tier: 120000, tierText: '120000' }), /200000-token context window \(66%\)/)
})

test('gaugeContext names the token count beside a resolved tier label that differs from it: 60% (120000 tokens)', () => {
  const c = gaugeContext({ warn: true, used: 130000, window: W, tier: 120000, tierText: '60%' })
  assert.ok(c.startsWith('doctrine gauge: this session has used 130000 tokens of a 200000-token context window (65%), reaching the auto-cycle tier 60% (120000 tokens).'), c)
})

test('gaugeContext\'s unknown warning states no token count, says the window is unknown with no window and names the 200000-token window with one', () => {
  const u = gaugeContext({ warn: true, used: null, window: null, tier: null, tierText: 'unknown', facts: [] })
  const uw = gaugeContext({ warn: true, used: null, window: W, tier: null, tierText: 'unknown', facts: [] })
  assert.equal(u, ['doctrine gauge: three context readings in a row were unknown, so the used tokens of a context window of unknown size are unknown and the auto-cycle warning fires as tier unknown.', ...ACTIONS].join(' '))
  assert.ok(uw.startsWith('doctrine gauge: three context readings in a row were unknown, so the used tokens of a 200000-token context window are unknown'), uw)
  assert.equal(uw, u.replace('a context window of unknown size', 'a 200000-token context window'))
})

test('gaugeContext without warn is the facts line alone, and empty with no facts', () => {
  assert.equal(gaugeContext({ facts: ['a', 'b'] }), 'doctrine gauge facts: a; b.')
  assert.equal(gaugeContext({}), '')
})

test('gaugeContext with a 3000-character fact (1500 p then 1500 s) keeps the 130000-token warning whole, both ready-line sentences included, and cuts to exactly GAUGE_MAX characters: the warning, the facts label, the head of the fact (p only) and an ellipsis; and cuts a 3000-character facts-only text to exactly GAUGE_MAX ending in an ellipsis', () => {
  const fact = 'p'.repeat(1500) + 's'.repeat(1500)
  const long = gaugeContext({ warn: true, used: 130000, window: W, tier: 120000, tierText: '120000', facts: [fact] })
  const head = ['doctrine gauge: this session has used 130000 tokens of a 200000-token context window (65%), reaching the auto-cycle tier 120000.', ...ACTIONS].join(' ')
  const label = 'doctrine gauge facts: '
  assert.equal(long, `${head} ${label}${'p'.repeat(GAUGE_MAX - head.length - 1 - label.length - 1)}…`)
  assert.equal(long.length, GAUGE_MAX)
  const factsOnly = gaugeContext({ facts: ['y'.repeat(3000)] })
  assert.equal(factsOnly, `doctrine gauge facts: ${'y'.repeat(3000)}.`.slice(0, GAUGE_MAX - 1) + '…')
})

// The class check (DR6-B1, RT7-B1), carried from the gauge selftest. Hub step 5 states the actions on the warning and
// the gauge's warning restates them. The pin: hub step 5's warning sentence is held here verbatim, so any edit to it
// fails, naming where it changed. The keys: the warning carries each key phrase exactly once, in order. An action
// added only to the warning, or worded without a key, is not seen.
const HUB = fs.readFileSync(path.join(import.meta.dirname, '..', 'plugins', 'doctrine', 'skills', 'doctrine', 'SKILL.md'), 'utf8')
const HUB_WARNING = /On the gauge's warning while auto-cycle is on,[^]*?as the message's last line\./.exec(HUB)?.[0] ?? ''
const HUB_PIN = "On the gauge's warning while auto-cycle is on, start no new wave, round or repair, wait for the seats already out, integrate their returns and write their record lines, then write the record's state line, run `doctrine-handoff`, append the ready line (one of the auto-cycle lines above) to the record, and end the turn with `auto-cycle: ready` as the message's last line."
const WARNING_KEYS = ['no new wave, round or repair', 'seats already out', 'integrat', 'record lines', 'state line', 'doctrine-handoff', 'ready line', 'last line']
const hubDrift = (sentence) => {
  if (sentence === HUB_PIN) return ''
  let i = 0
  while (i < sentence.length && sentence[i] === HUB_PIN[i]) i++
  return `hub step 5's warning sentence changed at character ${i}: now "${sentence.slice(i, i + 60)}", pinned "${HUB_PIN.slice(i, i + 60)}"`
}
const warningDrift = (text) => {
  const t = text.toLowerCase(), bad = []
  let at = -1
  for (const k of WARNING_KEYS) {
    const i = t.indexOf(k)
    if (i < 0 || t.indexOf(k, i + 1) >= 0 || i < at) bad.push(k)
    else at = i
  }
  return bad
}
const warningOf = (c) => c.slice(0, c.indexOf('doctrine gauge facts:') < 0 ? c.length : c.indexOf('doctrine gauge facts:'))
const LAST = 'The turn ends with `auto-cycle: ready` as the last line of the assistant message.'
// Drifted texts: [text, the drift its check must name].
const HUB_DRIFTS = {
  'an action added to the hub sentence': [HUB_WARNING.replace(', then write the record\'s state line', ', run the full test suite, then write the record\'s state line'), /changed at character \d+: now "run the full test suite/],
  'the integrate verb changed': [HUB_WARNING.replace('integrate their returns and write their record lines', 'write their returns and their record lines'), /changed at character \d+: now "write their returns/],
}
const WARNING_DRIFTS = {
  'the warning before the seats were waited for': [warningOf(ctx).replace(/No new wave, round or repair is started\. The seats already out are waited for\. Their returns are integrated and their record lines written\./, 'The work in hand is finished first, and no new wave, round or repair is started.'), ['seats already out', 'integrat', 'record lines']],
  'the final-message sentence moved before the handoff sentence': [warningOf(ctx).replace(` ${LAST}`, '').replace('doctrine-handoff is run after that.', `${LAST} doctrine-handoff is run after that.`), ['last line']],
}

test('hub step 5\'s warning sentence is the pinned one, and the pin and gaugeContext\'s warning each carry every key phrase exactly once in order', () => {
  assert.notEqual(HUB_WARNING, '')
  assert.equal(hubDrift(HUB_WARNING), '')
  assert.deepEqual(warningDrift(HUB_PIN), [])
  assert.deepEqual(warningDrift(warningOf(ctx)), [])
})

test('the pin names the change for an action added to the hub sentence and for its integrate verb changed; the keys name the seats, integrate and record-lines keys for the pre-wait warning and the last-line key for the moved final sentence', () => {
  for (const [name, [text, re]] of rows(HUB_DRIFTS)) assert.match(hubDrift(text), re, name)
  for (const [name, [text, keys]] of rows(WARNING_DRIFTS)) assert.deepEqual(warningDrift(text), keys, name)
})

test('the drift fixtures differ from what they drift from, read without the checks: the added suite run, no integrate verb, the pre-wait wording, and the last-line sentence placed before the handoff sentence', () => {
  assert.ok(HUB_WARNING.startsWith("On the gauge's warning while auto-cycle is on,") && /wait for the seats already out/.test(HUB_WARNING))
  const [added] = HUB_DRIFTS['an action added to the hub sentence']
  const [verb] = HUB_DRIFTS['the integrate verb changed']
  const [pre] = WARNING_DRIFTS['the warning before the seats were waited for']
  const [moved] = WARNING_DRIFTS['the final-message sentence moved before the handoff sentence']
  assert.ok(added.includes('run the full test suite, then write'))
  assert.ok(!verb.includes('integrate'))
  assert.ok(pre.includes('The work in hand is finished first') && !pre.includes('seats already out'))
  assert.ok(moved.indexOf(LAST) < moved.indexOf('doctrine-handoff is run') && moved.length === warningOf(ctx).length)
})
